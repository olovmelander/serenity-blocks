import {
    CLOUD_KEYBIND_KEYS, CLOUD_SETTINGS_KEYS, confirmedPreferenceEdits, isPreferenceId,
    validPreferenceReceipts, withPreferenceReceipt,
} from '../cloud-preferences.js';
import steamService from './steam-service.js';
import { legacyAwards, supportedRecordMetadata, validRun } from '../progression/record-book.js';
import { CloudRecordGenerations, protectedFile } from './cloud-record-generations.js';
import { mergeStillfallSolves, readStillfallSolves } from '../progression/stillfall-storage.js';
import { stillfallProgress } from '../stillfall/stillfall-progress.js';
import { STEAM_EVENTS, STEAM_STORAGE_KEYS } from './steam-config.js';
import { eventBus, EVENTS } from '../../events/event-bus.js';
import { migrateOdysseyProgressData } from '../odyssey/OdysseyStateManager.js';
import {
    ODYSSEY_SAVE_VERSION, canonicalOdysseyCompletions, getOdysseyCompletionThemeIds, normalizeOdysseyCompletion,
    supportedOdysseyMetadata, supportedOdysseySchema,
} from '../odyssey/odyssey-progress-schema.js';
import { resolveOwnedMusicPreference } from '../progression/music-preference.js';
import { LEGACY_SCORE_MODE, keepTopScoresPerMode, mergeStatisticsSnapshots } from '../progression/score-statistics.js';
import { CONTROLLER_LAYOUT_VERSION, migrateSerenityPadLayout } from '../controller-layout.js';

const CLOUD_FILES = {
    MANIFEST: 'cloud_manifest.json',
    UNLOCKS: 'unlocks.json',
    ODYSSEY: 'odyssey.json',
    SETTINGS: 'settings.json',
    KEYBINDS: 'keybinds.json',
    HIGHSCORES: 'highscores.json',
    STATS: 'stats.json',
    STILLFALL: 'stillfall.json',
};
const CLOUD_DOCUMENTS = Object.values(CLOUD_FILES).filter((file) => file !== CLOUD_FILES.MANIFEST);

const LEGACY_BINDINGS_RECEIPT = `${STEAM_STORAGE_KEYS.CLOUD_PENDING}.bindingsAck`;
const ODYSSEY_STORAGE_KEY = 'serenityBlocks_odysseyProgress';
const cloudWallClock = () => Date.now();

const validStillfallSave = (data) => data?.version === 1
    && (data.schemaVersion === undefined || data.schemaVersion === 1)
    && Array.isArray(data.solved) && data.solved.every((id) => typeof id === 'string' && id.length < 100);

// The unlocks, Odyssey, score and stats uploads first merge the remote copy, so a
// write can never erase what another device added. These two are uploaded whole:
// each upload replaces every key of the cloud copy. Until this session has read the
// cloud, they would put this device's values, defaults included, over what another
// device chose, so they wait for that read (_syncFile). No upload ever goes through
// SteamService's offline queue, which replays blind writes before the first read;
// unsent uploads wait in pendingUploads, which is saved, instead.
const WHOLE_DOCUMENTS = new Set([CLOUD_FILES.SETTINGS, CLOUD_FILES.KEYBINDS]);
const preferenceFields = (file) => (file === CLOUD_FILES.SETTINGS ? CLOUD_SETTINGS_KEYS : CLOUD_KEYBIND_KEYS);
const NO_OFFLINE_QUEUE = { queueIfOffline: false };
const cloudDisabled = () => steamService.isAvailable?.() && steamService.getCapabilities?.()?.cloud === false;

const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

const fallbackHash = (input) => {
    let hash = 0;
    for (let i = 0; i < input.length; i++) {
        hash = ((hash << 5) - hash) + input.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash).toString(16).padStart(8, '0');
};

const safeParse = (raw) => {
    if (!raw || typeof raw !== 'string') return null;
    try {
        return JSON.parse(raw);
    } catch (err) {
        return null;
    }
};

const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);
const validPendingEntry = (entry) => isRecord(entry)
    && (entry.preferenceId === undefined || isPreferenceId(entry.preferenceId))
    && (entry.edits === undefined
        || (Array.isArray(entry.edits) && entry.edits.every((key) => typeof key === 'string')));
const validPreferences = (fileName, doc) => {
    if (!isRecord(doc) || (doc.version !== undefined && doc.version !== 1)
        || (doc.schemaVersion !== undefined && doc.schemaVersion !== 1)) return false;
    if (!validPreferenceReceipts(doc.preferenceReceipts, preferenceFields(fileName))) return false;
    if (fileName === CLOUD_FILES.SETTINGS) {
        return doc.settings === undefined ? CLOUD_SETTINGS_KEYS.some((key) => key in doc) : isRecord(doc.settings);
    }
    const keys = doc.keybinds === undefined ? doc : doc.keybinds;
    if (!isRecord(keys) || !CLOUD_KEYBIND_KEYS.some((key) => key in keys)) return false;
    const version = keys.controllerLayoutVersion;
    if (version !== undefined && (!Number.isInteger(version) || version < 1 || version > CONTROLLER_LAYOUT_VERSION)) {
        return false;
    }
    return CLOUD_KEYBIND_KEYS.every((key) => key === 'controllerLayoutVersion'
        || keys[key] === undefined || isRecord(keys[key]));
};

const scoreKey = (entry) => entry.runId || [
    entry.mode || LEGACY_SCORE_MODE,
    entry.score ?? 0,
    entry.lines ?? 0,
    entry.level ?? 0,
    entry.timestamp ?? 0,
].join('|');
const journeyStampOf = (data) => (typeof data?.journeyStartedAt === 'string' ? data.journeyStartedAt : '');
// A clear an older build saved without a star is still a clear, here as on the map (owner
// decision 2026-11-18): dropping it erased it on this device and in the upload that followed.
const retiredEntries = (records) => Object.entries(isRecord(records) ? records : {})
    .map(([id, entry]) => [id, normalizeOdysseyCompletion(entry, { minStars: 0 })]).filter(([, entry]) => entry);
const odysseyCounters = (statistics) => Object.fromEntries(Object.entries(isRecord(statistics) ? statistics : {})
    .map(([key, value]) => [key, Number.isFinite(value) && value >= 0 ? value : 0]));

const pickKeys = (obj, keys) => {
    const output = {};
    keys.forEach((key) => {
        if (obj && Object.prototype.hasOwnProperty.call(obj, key)) {
            output[key] = obj[key];
        }
    });
    return output;
};

const toTimestamp = (value) => {
    if (!value || (typeof value !== 'string' && typeof value !== 'number')
        || (typeof value === 'string' && !value.trim())) return null;
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
    const asNumber = Number(value);
    return Number.isFinite(asNumber) && Number.isFinite(new Date(asNumber).getTime()) ? asNumber : null;
};

const releaseSubscriptions = (subscriptions) => {
    subscriptions.splice(0).forEach((unsubscribe) => {
        try {
            unsubscribe?.();
        } catch (error) {
            console.warn('[SteamCloud] Subscription cleanup failed:', error);
        }
    });
};

export class SteamCloudSyncManager {
    constructor({
        settingsManager, highScoreManager, themeCollection, getOdysseyState, now = cloudWallClock,
    } = {}) {
        this.now = now;
        this.settingsManager = settingsManager || null;
        this.highScoreManager = highScoreManager || null;
        this.themeCollection = themeCollection || null;
        this.getOdysseyState = getOdysseyState || (() => null);

        this.deviceId = this._loadDeviceId();
        this.manifest = this._loadManifest();
        this.generations = new CloudRecordGenerations({
            service: steamService,
            device: this.deviceId,
            hash: (json) => this._computeHash(json),
            apply: async (name, data) => {
                if ([CLOUD_FILES.HIGHSCORES, CLOUD_FILES.STATS].includes(name)) this._validated(name, JSON.stringify(data));
                const applied = await this._applyCloudData(name, data);
                if (applied !== false) this._confirmBaseline(name, data);
                return applied;
            },
            quarantine: (name, raw) => this._quarantine(name, raw),
            newer: (name, data) => this._newerCloudData(name, data),
        });
        this.recovered = false;
        this.cloudIssue = null;
        this.recoveryReadDone = false;
        this.pendingUploads = new Map();
        this.flushTimer = null;
        this.debounceMs = 1500;
        this.syncInProgress = false;
        this.suppressLocalEvents = false;
        this.periodicTimer = null;
        this.initialSyncTimer = null;
        this.initialized = false;
        this.backgroundSyncStopped = false;
        this.disposed = false;
        this.localSubscriptions = [];
        this.backgroundSubscriptions = [];
        this.flushPromise = null;
        this.flushRequested = false;
        this.uploadingEntries = new Map();
        // Settings and keybind keys edited here since this device's last acknowledged
        // upload of their document: the only keys it may keep over the cloud copy.
        this.localEdits = new Map();
        this.localEditRevisions = new Map();
        // Older versions recorded only the layout name in the upload list.
        // A newer action edit cannot narrow that claim before its first ACK.
        this.legacyBindingLayouts = new Set();
        this.legacyPreferences = new Map();
        // The cloud manifest this session last read, and the whole documents whose cloud
        // copy it has reconciled with. Null until the first read: no manifest goes up.
        this.cloudManifestSeen = null;
        this.manifestUploads = new Map();
        this.manifestRetries = new WeakSet();
        this.manifestWrite = Promise.resolve();
        this.rebuiltManifestSource = undefined;
        this.reconciledFiles = new Set();
        this.preferenceCopies = new Map();
        this.pendingLoaded = false;
        this._loadPending();
        if (steamService.records) {
            steamService.records.manager = this.highScoreManager;
            this.onBaseline = () => {
                if (this.disposed || steamService.records?.onBaseline !== this.onBaseline) return;
                this.queueUpload(CLOUD_FILES.STATS, { flush: true });
            };
            steamService.records.onBaseline = this.onBaseline;
        }
    }

    initialize() {
        if (this.initialized || this.backgroundSyncStopped) return;
        this.initialized = true;
        this._registerEventHandlers();
        this._scheduleInitialSync();
        this._schedulePeriodicSync();
    }

    _registerEventHandlers() {
        this.localSubscriptions.push(this.themeCollection?.subscribe((event) => {
            if (this.disposed || this.suppressLocalEvents || event.source === 'cloud') return;
            this.queueUpload(CLOUD_FILES.UNLOCKS);
        }));
        const onSettingsSaved = (event) => {
            if (this.disposed || this.suppressLocalEvents) return;
            const dirtyKeys = event?.dirtyKeys;
            // Older save callers omit metadata; keep their full sync behavior.
            if (!dirtyKeys || dirtyKeys.some((key) => CLOUD_SETTINGS_KEYS.includes(key))) {
                this._noteLocalEdits(CLOUD_FILES.SETTINGS, dirtyKeys, CLOUD_SETTINGS_KEYS);
                this.queueUpload(CLOUD_FILES.SETTINGS);
            }
            if (!dirtyKeys || dirtyKeys.some((key) => CLOUD_KEYBIND_KEYS.includes(key))) {
                this._noteLocalEdits(CLOUD_FILES.KEYBINDS, dirtyKeys, CLOUD_KEYBIND_KEYS);
                this.queueUpload(CLOUD_FILES.KEYBINDS);
            }
        };
        this.localSubscriptions.push(eventBus.on(EVENTS.SETTINGS_CHANGED, onSettingsSaved));
        const startupEdits = this.settingsManager?.takeStartupEdits?.();
        if (startupEdits?.length) onSettingsSaved({ dirtyKeys: startupEdits });

        this.localSubscriptions.push(eventBus.on(EVENTS.ODYSSEY_SAVED, () => {
            if (this.disposed || this.suppressLocalEvents) return;
            this.queueUpload(CLOUD_FILES.ODYSSEY);
        }));

        this.localSubscriptions.push(eventBus.on('stillfall:solved', () => this.queueUpload(CLOUD_FILES.STILLFALL)));
        this.localSubscriptions.push(eventBus.on(EVENTS.HIGH_SCORE_SAVED, () => {
            if (this.disposed || this.suppressLocalEvents) return;
            steamService.records?.flush();
            this.queueUpload(CLOUD_FILES.HIGHSCORES);
            this.queueUpload(CLOUD_FILES.STATS);
        }));

        this.backgroundSubscriptions.push(steamService.on('steam:reconnected', () => {
            if (!this.backgroundSyncStopped) this.syncFromCloud();
        }));

        this.backgroundSubscriptions.push(steamService.on(STEAM_EVENTS.CAPABILITIES_UPDATED, (caps) => {
            if (!this.backgroundSyncStopped && caps?.cloud) {
                this.syncFromCloud();
                this._flushPendingUploads();
            }
        }));
    }

    /** Stop passive work, but still capture the settings/mode saves made during cleanup. */
    quiesceBackgroundSync() {
        this.backgroundSyncStopped = true;
        clearTimeout(this.initialSyncTimer);
        clearInterval(this.periodicTimer);
        clearTimeout(this.flushTimer);
        this.initialSyncTimer = null;
        this.periodicTimer = null;
        this.flushTimer = null;
        releaseSubscriptions(this.backgroundSubscriptions);
    }

    /** Called after final local saves. Explicit quit flushes and uploader unions remain usable. */
    dispose() {
        this.quiesceBackgroundSync();
        this.disposed = true;
        if (this.onBaseline && steamService.records?.onBaseline === this.onBaseline) {
            steamService.records.onBaseline = null;
            steamService.records.manager = null;
        }
        releaseSubscriptions(this.localSubscriptions);
    }

    _scheduleInitialSync() {
        if (this.backgroundSyncStopped) return;
        this.initialSyncTimer = setTimeout(() => {
            this.initialSyncTimer = null;
            if (!this.backgroundSyncStopped) this.syncFromCloud();
        }, 2500);
    }

    _schedulePeriodicSync() {
        if (this.backgroundSyncStopped) return;
        if (this.periodicTimer !== null) {
            clearInterval(this.periodicTimer);
        }
        this.periodicTimer = setInterval(() => {
            if (!this.backgroundSyncStopped) this.syncFromCloud();
        }, 15 * 60 * 1000);
    }

    async queueUpload(fileName, { flush = false } = {}) {
        // Queue only the dirty category. Export, serialization and hashing happen
        // once after the debounce, using the latest settings rather than each input.
        this.pendingUploads.set(fileName, { queuedAt: this.now() });
        this._savePending();
        // The Cloud switch blocks network access. The next launch still
        // needs the keys edited here to protect them during reconciliation.
        if (cloudDisabled()) return;
        if (flush) {
            if (this.flushPromise) await this.flushPromise;
            await this._flushPendingUploads();
        } else this._scheduleFlush();
    }

    _scheduleFlush() {
        if (this.backgroundSyncStopped) return;
        if (this.flushTimer !== null) {
            clearTimeout(this.flushTimer);
        }
        this.flushTimer = setTimeout(() => {
            this.flushTimer = null;
            if (!this.backgroundSyncStopped) this._flushPendingUploads();
        }, this.debounceMs);
    }

    /**
     * Upload what is still waiting out the debounce now (before the desktop app quits,
     * src/utils/page-teardown.js). A call during a running upload only waits for it, so
     * a second pass sends what was queued meanwhile. Failed uploads stay queued.
     */
    async flushPendingUploads() {
        await this._flushPendingUploads();
        if (this.pendingUploads.size > 0) await this._flushPendingUploads();
    }

    async _flushPendingUploads() {
        if (this.flushTimer !== null) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
        if (this.flushPromise) {
            this.flushRequested = true;
            await this.flushPromise;
            return;
        }
        if (this.pendingUploads.size === 0) {
            await this._uploadManifest();
            return;
        }
        this.flushPromise = this._flushUploadEntries();
        try {
            await this.flushPromise;
        } finally {
            this.flushPromise = null;
            if (this.flushRequested) {
                this.flushRequested = false;
                if (this.pendingUploads.size > 0) this._scheduleFlush();
            }
        }
    }

    async _flushUploadEntries() {
        if (cloudDisabled()) return;

        const entries = Array.from(this.pendingUploads.entries())
            .filter(([fileName]) => this._mayUpload(fileName));
        // Every unacknowledged batch entry remains durable, including files
        // waiting behind the active upload when another save rewrites the ledger.
        entries.forEach(([fileName, entry]) => this.uploadingEntries.set(fileName, entry));
        entries.forEach(([fileName]) => this.pendingUploads.delete(fileName));
        /* eslint-disable no-await-in-loop -- Each ledger entry reconciles and verifies its own write before the next starts. */
        for (const [fileName, entry] of entries) {
            const { payload: cachedPayload } = entry;
            let payload = cachedPayload;
            // A cached retry owns the revisions in that payload, even if a newer
            // save arrives while this file waits behind another batch entry.
            const editsSent = (cachedPayload && entry.editRevisions)
                || new Map([...(this.localEdits.get(fileName) || [])]
                    .map((key) => [key, this.localEditRevisions.get(fileName)?.get(key)]));
            try {
                if (fileName === CLOUD_FILES.UNLOCKS && this.themeCollection) {
                    // A queued local grant can upload BEFORE initial sync, or
                    // after another device earned a reward. Read and union at
                    // the write boundary too; otherwise this upload would erase
                    // the only remote copy before reconciliation could read it.
                    const remote = await steamService.cloudRead(fileName);
                    if (!remote?.supported || remote.success === false) {
                        throw new Error('Collection cloud read unavailable');
                    }
                    if (remote.data) {
                        const data = safeParse(remote.data);
                        if (!data || !this.themeCollection.applyCloudData(data)) {
                            this._quarantine(fileName, remote.data);
                            if (this._newerCloudData(fileName, data) || !this.generations.restoredFiles.has(fileName)) throw new Error('Collection cloud document could not be preserved');
                        }
                    }
                    // A retry must export the current union, never the cached
                    // pre-union snapshot retained after an earlier failed write.
                    payload = null;
                }
                if (fileName === CLOUD_FILES.ODYSSEY) {
                    // Played-theme history can be the only recovery evidence
                    // after a collection write fails. Preserve remote history
                    // before every upload, including a newer local clock.
                    const remote = await steamService.cloudRead(fileName);
                    if (!remote?.supported || remote.success === false) {
                        throw new Error('Odyssey cloud read unavailable');
                    }
                    const local = this._exportOdyssey();
                    if (local === undefined) throw new Error('Local Odyssey progress unavailable');
                    let incoming = remote.data ? safeParse(remote.data) : local;
                    if (remote.data && !incoming && this.generations.restoredFiles.has(fileName)) {
                        this._quarantine(fileName, remote.data);
                        incoming = local;
                    }
                    if (remote.data && incoming) {
                        if (!supportedOdysseyMetadata(incoming)) {
                            this._quarantine(fileName, remote.data);
                            throw new Error('Incompatible Odyssey cloud document');
                        }
                        migrateOdysseyProgressData(incoming);
                        if (Number(incoming.version) === ODYSSEY_SAVE_VERSION) {
                            await this._recoverAwards(fileName, incoming);
                        }
                    }
                    // A device that has never opened the Odyssey has nothing to send;
                    // retrying would block every later download of another device's journey.
                    if (!local && !remote.data) continue;
                    // With no local save, applying the cloud copy merges it into a fresh one,
                    // and the upload below sends that merged result back.
                    if (!incoming || !this._applyOdyssey(incoming)) {
                        throw new Error('Odyssey cloud document could not be preserved');
                    }
                    payload = null;
                }
                if (fileName === CLOUD_FILES.STILLFALL) {
                    const remote = await steamService.cloudRead(fileName);
                    if (!remote?.supported || remote.success === false) throw new Error('Puzzle progress unavailable');
                    const data = remote.data == null ? { version: 1, solved: [] } : safeParse(remote.data);
                    if (!validStillfallSave(data)) {
                        this._quarantine(fileName, remote.data);
                        throw new Error('Puzzle progress needs recovery');
                    }
                    if (!await this._applyCloudData(fileName, data)) throw new Error('Local solves unavailable');
                    payload = null;
                }
                if ((fileName === CLOUD_FILES.HIGHSCORES || fileName === CLOUD_FILES.STATS)
                    && this.highScoreManager) {
                    // Another device's games may not be here yet: first launch,
                    // offline play, or a save queued before the initial sync.
                    await this._mergeRemoteRecords(fileName);
                    payload = null;
                }
                payload ||= await this._buildLocalPayload(fileName, {
                    includeUpdatedAt: true, updatedAt: entry.queuedAt, forUpload: true,
                });
                if (payload && this.preferenceCopies.has(fileName)) {
                    // Refresh may adopt another device's changes before the
                    // combined upload is ready. Never cache the old snapshot
                    // for that new baseline if the rebuild throws.
                    const candidate = payload;
                    payload = null;
                    payload = await this._refreshPreferenceUpload(fileName, candidate);
                }
                if (!payload) continue;
                if (this._usesGenerations() && protectedFile(fileName)) {
                    await this.generations.write(fileName, payload.json);
                    this._confirmBaseline(fileName, JSON.parse(payload.json));
                }
                const result = await steamService.cloudWrite(fileName, payload.json, NO_OFFLINE_QUEUE);
                if (result?.supported && result.success !== false && !result.queued) {
                    this._indexUpload(fileName, payload);
                    if (WHOLE_DOCUMENTS.has(fileName)) this.preferenceCopies.set(fileName, payload.json);
                    this._forgetLocalEdits(fileName, editsSent);
                    if (fileName === CLOUD_FILES.STATS && this.recovered) this._recordsReady();
                    continue;
                }
                throw new Error(result?.error || 'Steam did not confirm the Cloud write');
            } catch (error) {
                this.cloudIssue = `Steam Cloud save pending for ${fileName}. ${error.message}`;
                console.warn('[SteamCloud] Upload deferred:', fileName, error.message);
            } finally {
                this.uploadingEntries.delete(fileName);
            }
            // Retain the exact failed payload, but never replace newer edits that
            // arrived while hashing or uploading this entry.
            if (!this.pendingUploads.has(fileName)) {
                this.pendingUploads.set(fileName, { ...entry, payload, editRevisions: editsSent });
            }
        }
        /* eslint-enable no-await-in-loop */
        this._savePending();
        await this._uploadManifest();
    }

    async syncFromCloud() {
        if (this.backgroundSyncStopped || this.syncInProgress) return;
        this.syncInProgress = true;
        // A refresh may discover a new file from a different build. A
        // debounce firing during that read must wait for the verdict.
        WHOLE_DOCUMENTS.forEach((name) => this.reconciledFiles.delete(name));

        try {
            await steamService.waitForInit();
            if (this.backgroundSyncStopped || !steamService.isAvailable()) return;
            const capabilities = steamService.getCapabilities ? steamService.getCapabilities() : {};
            if (capabilities.cloud === false) return;

            if (this._usesGenerations()) {
                this.recoveryReadDone = false;
                const recovered = await this.generations.restore();
                if (this.backgroundSyncStopped) return;
                this.recovered = recovered;
                if (!this.recovered) {
                    this.cloudIssue = 'Cloud recovery needs an intact copy or a newer game.';
                    return;
                }
            }
            const manifestResponse = await steamService.cloudRead(CLOUD_FILES.MANIFEST);
            if (this.backgroundSyncStopped || !manifestResponse?.supported || manifestResponse.success === false) {
                return;
            }

            let cloudManifest = null;
            this.rebuiltManifestSource = undefined;
            const remoteNames = (manifestResponse.data == null && this._usesGenerations()) ? (await steamService.cloudList()).map((f) => f.name) : [];
            if (this.backgroundSyncStopped) return;
            if (manifestResponse.data != null || remoteNames.some((name) => Object.values(CLOUD_FILES).includes(name))) {
                try { cloudManifest = this._validated(CLOUD_FILES.MANIFEST, manifestResponse.data); } catch {
                    // Even a damaged legacy index can have healthy payloads. Read them individually
                    // before authorizing any write, including settings and controller bindings.
                    const original = safeParse(manifestResponse.data);
                    if (!this._usesGenerations() || original?.schemaVersion > 1 || original?.version > 1) return;
                    this.rebuiltManifestSource = manifestResponse.data;
                    cloudManifest = { files: {} };
                    const rebuilt = await this._visitCloudFiles(async (name) => {
                        const raw = await steamService.cloudRead(name);
                        if (this.backgroundSyncStopped || !raw?.supported || raw.success === false) return false;
                        if (raw.data == null) return true;
                        const parsed = safeParse(raw.data);
                        if (!parsed) {
                            this._quarantine(name, raw.data);
                            return this.generations.restoredFiles.has(name);
                        }
                        cloudManifest.files[name] = {
                            hash: await this._computeHash(raw.data),
                            updatedAt: parsed.updatedAt || 0,
                        };
                        return true;
                    });
                    if (!rebuilt || this.backgroundSyncStopped) return;
                }
            }
            this.recoveryReadDone = true;
            if (this.cloudIssue?.startsWith('Cloud recovery pending') || this.cloudIssue?.startsWith('Cloud recovery needs')) this.cloudIssue = null;
            if (!cloudManifest || !cloudManifest.files) {
                // No other device has written anything this device could overwrite.
                this.cloudManifestSeen = { files: {} };
                await this._pushAllLocal();
                if (!this.backgroundSyncStopped && this.recovered) this._recordsReady();
                return;
            }
            this.cloudManifestSeen = cloudManifest;

            await this._bootstrapLocalManifest();
            if (this.backgroundSyncStopped) return;

            await this._visitCloudFiles((name) => this._syncFile(name, this.cloudManifestSeen));
            if (this.backgroundSyncStopped) return;

            await this._uploadManifest();
            if (!this.backgroundSyncStopped && this.recovered) this._recordsReady();
        } catch (error) {
            if (this.backgroundSyncStopped) return;
            this.cloudIssue = `Cloud recovery pending: ${error.message}`;
            console.warn('[SteamCloud] Recovery pending:', error.message);
        } finally {
            this.syncInProgress = false;
        }
    }

    async _syncFile(fileName, cloudManifest) {
        if (this.backgroundSyncStopped) return;
        // Local edits remain the authority until their queued snapshot has been
        // built and acknowledged. A cloud refresh must not replace that source
        // while the debounce or an asynchronous upload is still in progress.
        if (this.flushPromise) await this.flushPromise;
        if (this.backgroundSyncStopped) return;
        const cloudEntry = cloudManifest.files?.[fileName] || null;
        if (WHOLE_DOCUMENTS.has(fileName)) {
            // Acknowledged preferences are a copy, not a local edit. Re-read a
            // changed document even when its writer's wall clock runs behind.
            if (this.reconciledFiles.has(fileName)) {
                if (this.pendingUploads.has(fileName)) {
                    await this._flushPendingUploads(); // Re-reads the file before writing.
                    if (!this.pendingUploads.has(fileName)) this._restoreCollectionChoices(fileName);
                    return;
                }
                if (cloudEntry?.hash && cloudEntry.hash === this.manifest.files?.[fileName]?.hash) {
                    this._restoreCollectionChoices(fileName);
                    return;
                }
                // Hold new edits through the async read just as on first launch.
                this.reconciledFiles.delete(fileName);
            }
            await this._adoptCloudUnderLocalEdits(fileName, cloudEntry);
            return;
        }
        const records = fileName === CLOUD_FILES.ODYSSEY || (this.highScoreManager
            && (fileName === CLOUD_FILES.HIGHSCORES || fileName === CLOUD_FILES.STATS));
        if (records && !this.reconciledFiles.has(fileName) && !this.pendingUploads.has(fileName)
            && this.manifest.files?.[fileName]?.hash === cloudEntry?.hash) {
            // Receipt recovery or a cleared orb can precede the Cloud listeners.
            // Check actual data once on startup, reusing the acknowledged timestamp
            // so unchanged records still match. Two missing entries count as equal.
            const snapshot = this._captureLocalReadState(fileName);
            const live = await this._buildLocalPayload(fileName, { updatedAt: cloudEntry?.updatedAt });
            if (this.backgroundSyncStopped || this._hasLocalChangesSinceRead(fileName, snapshot)) return;
            if (live === undefined) return; // Retry an unreadable local profile on the next sync.
            if (live?.hash !== cloudEntry?.hash) await this.queueUpload(fileName, { flush: true });
            this.reconciledFiles.add(fileName);
            return;
        }
        this.reconciledFiles.add(fileName);
        if (this.pendingUploads.has(fileName)) {
            await this._flushPendingUploads();
            if (this.backgroundSyncStopped || this.pendingUploads.has(fileName)) return;
            if (records || fileName === CLOUD_FILES.STILLFALL) return; // The flush just merged both copies.
        }
        const localEntry = this.manifest.files?.[fileName] || null;

        // A solve can still be in memory after a storage failure. Compare the live
        // union, not the last manifest or the clocks on the two devices. The uploader
        // reads the remote list again just before merging and writing both copies.
        if (fileName === CLOUD_FILES.STILLFALL) {
            const live = await this._buildLocalPayload(fileName);
            if (this.backgroundSyncStopped) return;
            if (live?.hash !== cloudEntry?.hash) {
                await this.queueUpload(fileName, { flush: true });
            } else if (live) {
                // Memory and disk can each be missing part of the matching union.
                const applied = await this._applyCloudData(fileName, JSON.parse(live.json));
                if (applied && localEntry?.hash !== live.hash) {
                    this._updateManifestEntry(fileName, { ...live, updatedAt: cloudEntry.updatedAt });
                }
            }
            return;
        }

        // Cosmetic ownership is monotonic on EVERY device/clock ordering, not
        // just the timestamp-tie conflict path used by settings documents.
        if (fileName === CLOUD_FILES.UNLOCKS && this.themeCollection) {
            const liveHash = await this._computeHash(JSON.stringify(this.themeCollection.exportData()));
            if (this.backgroundSyncStopped) return;
            if (cloudEntry && (localEntry?.hash !== cloudEntry.hash || liveHash !== cloudEntry.hash)) {
                await this._mergeUnlocksFromCloud();
            } else if (!cloudEntry) await this.queueUpload(fileName, { flush: true });
            return;
        }

        if (!localEntry && !cloudEntry) return;

        if (!localEntry && cloudEntry) {
            await this._downloadAndApply(fileName, cloudEntry);
            return;
        }

        if (localEntry && !cloudEntry) {
            await this.queueUpload(fileName, { flush: true });
            return;
        }

        if (localEntry.hash && cloudEntry.hash && localEntry.hash === cloudEntry.hash) {
            return;
        }

        if ((cloudEntry.updatedAt || 0) > (localEntry.updatedAt || 0)) {
            await this._downloadAndApply(fileName, cloudEntry);
            return;
        }

        if ((localEntry.updatedAt || 0) > (cloudEntry.updatedAt || 0)) {
            await this.queueUpload(fileName, { flush: true });
            return;
        }

        await this._mergeConflict(fileName);
    }

    /**
     * Even a missing index entry can have an intact file. Hold uploads
     * through the read and hash, then fold in all edits made while waiting.
     */
    async _adoptCloudUnderLocalEdits(fileName, cloudEntry) {
        if (this.backgroundSyncStopped || !this.settingsManager) return;
        // Defer both adoption and publication while the local profile is unreadable.
        if (!this._loadPending() || this.settingsManager.ensureStorageReady?.() === false) return;
        // The profile may have become readable only after event registration.
        const recovered = this.settingsManager.takeStartupEdits?.() || [];
        const fields = preferenceFields(fileName);
        this._noteLocalEdits(fileName, recovered.filter((key) => !this.localEdits.get(fileName)?.has(key)), fields);
        const response = await steamService.cloudRead(fileName);
        if (this.backgroundSyncStopped) return;
        const absent = response?.data == null && !cloudEntry
            && (response?.missing === true || response?.success === true);
        if (!response?.supported || response.success === false || (response.data == null && !absent)) {
            this.cloudIssue = `Cloud read pending for ${fileName}`;
            return;
        }
        if (this.cloudIssue === `Cloud read pending for ${fileName}`) this.cloudIssue = null;
        if (absent) {
            if (!this._flushLiveSettingsBeforeCloudApply(fileName)) return;
            this.preferenceCopies.set(fileName, null);
            this.reconciledFiles.add(fileName);
            await this.queueUpload(fileName, { flush: true });
            return;
        }
        const cloudData = safeParse(response.data);
        if (!validPreferences(fileName, cloudData)) {
            this._quarantine(fileName, response.data);
            return;
        }
        const hash = await this._computeHash(response.data);
        if (this.backgroundSyncStopped) return;
        if (this.cloudIssue === `Cloud recovery needed for ${fileName}`) this.cloudIssue = null;
        if (!this._flushLiveSettingsBeforeCloudApply(fileName)) return;
        const edited = this._applyPreferenceEdits(fileName, cloudData);
        if (!edited) return;
        this.preferenceCopies.set(fileName, response.data);
        this.reconciledFiles.add(fileName);
        if (edited.length > 0) {
            // The union holds the cloud's values, so it is newer than the cloud copy.
            this.pendingUploads.set(fileName, { queuedAt: this.now() });
            await this._flushPendingUploads();
            return;
        }
        // Nothing chosen here survives: the cloud copy stands and nothing goes up.
        const attempted = this.pendingUploads.get(fileName)?.payload;
        this.pendingUploads.delete(fileName);
        this._savePending();
        if (attempted?.json === response.data) {
            this._indexUpload(fileName, attempted);
            return;
        }
        this._updateManifestEntry(fileName, {
            hash, updatedAt: cloudEntry?.updatedAt ?? cloudData.updatedAt ?? this.now(), json: response.data,
        });
    }

    // Both initial adoption and an upload retry read the actual document.
    // Its receipt can confirm a write even when we lost the local ack or
    // Steam wrote the file without returning a successful response.
    _retirePublishedEdits(fileName, receipts) {
        const edits = this.localEdits.get(fileName);
        if (!edits || !receipts) return true;
        // A whole-layout upload and a subsequent remap can share a key.
        // Only the profile's own receipt may retire that later remap.
        const legacy = this.legacyPreferences.get(fileName);
        const published = confirmedPreferenceEdits(receipts, legacy)?.keys || [];
        const fields = preferenceFields(fileName).filter((key) => (
            edits.has(key) && (!this.legacyBindingLayouts.has(key) || published.includes(key))
        ));
        const batch = this.settingsManager.savedPreferenceEdits?.(fields);
        const confirmed = confirmedPreferenceEdits(receipts, batch);
        if (!confirmed && !published.length) return true;
        const { keys, partial } = confirmed || { keys: [], partial: new Map() };
        if (confirmed && !this.settingsManager.acknowledgePreferenceEdits(keys, partial)) return false;
        for (const key of published) {
            this.legacyBindingLayouts.delete(key);
            delete legacy.edits[key];
        }
        if (legacy && !Object.keys(legacy.edits).length) this.legacyPreferences.delete(fileName);
        const pending = new Set(this.settingsManager.takeStartupEdits());
        for (const key of [...published, ...keys, ...partial.keys()]) {
            if (pending.has(key)) continue;
            edits.delete(key);
            this.localEditRevisions.get(fileName)?.delete(key);
        }
        if (!edits.size) {
            this.localEdits.delete(fileName);
            this.localEditRevisions.delete(fileName);
        }
        return true;
    }

    _applyPreferenceEdits(fileName, cloudData) {
        if (!this._retirePublishedEdits(fileName, cloudData.preferenceReceipts)) return null;
        const isSettings = fileName === CLOUD_FILES.SETTINGS;
        let cloudValues = cloudData.settings || cloudData;
        if (!isSettings) cloudValues = cloudData.keyBindings ? cloudData : (cloudData.keybinds || cloudData);
        const fields = preferenceFields(fileName);
        const editedFields = () => [...(this.localEdits.get(fileName) || [])].filter((key) => fields.includes(key));
        const union = pickKeys(cloudValues, fields);
        if (!isSettings) {
            // Migrate the remote layout before mixing in current-layout choices.
            union.serenityGamepadBindings = migrateSerenityPadLayout(
                union.serenityGamepadBindings,
                union.controllerLayoutVersion,
            );
            union.controllerLayoutVersion = CONTROLLER_LAYOUT_VERSION;
        }
        const local = (isSettings && this.settingsManager.getSavedSettings?.()) || this.settingsManager.get();
        for (const key of editedFields()) {
            if (!Object.hasOwn(local, key)) continue;
            const partial = !isSettings && key.endsWith('Bindings') && !this.legacyBindingLayouts.has(key);
            union[key] = partial && this.settingsManager.mergePendingBindings
                ? this.settingsManager.mergePendingBindings(key, union[key]) : local[key];
        }
        const applied = isSettings ? this._applySettings(union) : this._applyKeybinds(union);
        // A listener may have saved another choice while observing the
        // imported values. Keep its new upload in this reconciliation.
        return applied === false ? null : editedFields();
    }

    /** The next periodic sync may be 15 minutes away. Check the actual
     * document, including on an exact-payload retry, just before writing. */
    async _refreshPreferenceUpload(fileName, payload) {
        const previous = this.preferenceCopies.get(fileName);
        const remote = await steamService.cloudRead(fileName);
        if (!remote?.supported || remote.success === false) throw new Error('Preference read unavailable');
        if (remote.data === previous) return payload;
        if (remote.data == null) throw new Error('Preference file missing');
        const data = safeParse(remote.data);
        if (!validPreferences(fileName, data)) {
            this._quarantine(fileName, remote.data);
            throw new Error('Incompatible preferences');
        }
        // Quit can flush an unchanged document. A changed one needs the live
        // controls to reconcile it, so defer that merge until the next launch.
        if (this.backgroundSyncStopped) throw new Error('Preferences changed during shutdown');
        if (!this._flushLiveSettingsBeforeCloudApply(fileName)) throw new Error('Local preference save pending');
        if (this.pendingUploads.has(fileName)) return null; // newer edits own the next comparison
        const edits = this._applyPreferenceEdits(fileName, data);
        if (!edits) throw new Error('Local preference import pending');
        this.preferenceCopies.set(fileName, remote.data);
        if (!edits.length) {
            if (remote.data === payload.json) this._indexUpload(fileName, payload);
            return null;
        }
        return this._buildLocalPayload(fileName, { forUpload: true });
    }

    _mayUpload(fileName) {
        if (this._usesGenerations() && (!this.recovered || !this.recoveryReadDone)) return false;
        return !WHOLE_DOCUMENTS.has(fileName)
            || (this.pendingLoaded && !this.settingsManager?.storageReadBlocked && this.reconciledFiles.has(fileName));
    }

    _noteLocalEdits(fileName, dirtyKeys, cloudKeys) {
        // Older save callers omit the changed keys; there is nothing to keep for them.
        if (!dirtyKeys) return;
        const edits = this.localEdits.get(fileName) || new Set();
        const revisions = this.localEditRevisions.get(fileName) || new Map();
        dirtyKeys.forEach((key) => {
            if (cloudKeys.includes(key)) {
                edits.add(key);
                revisions.set(key, this.settingsManager?.bindingEditSnapshot?.(key) || {});
            }
        });
        if (edits.size > 0) {
            this.localEdits.set(fileName, edits);
            this.localEditRevisions.set(fileName, revisions);
        }
    }

    _forgetLocalEdits(fileName, sentEdits) {
        const edits = this.localEdits.get(fileName);
        if (!edits) return;
        this.legacyPreferences.delete(fileName);
        const revisions = this.localEditRevisions.get(fileName);
        const acknowledged = [];
        const partial = new Map();
        if (fileName === CLOUD_FILES.KEYBINDS && this.legacyBindingLayouts.size && this.legacyBindingEntry) {
            // A locked upload list may survive this confirmation. Only its
            // exact old entry is retired. Current edits live in the profile.
            try {
                localStorage.setItem(LEGACY_BINDINGS_RECEIPT, this.legacyBindingEntry);
            } catch {
                // The normal ledger write below can still complete.
            }
        }
        // An older snapshot cannot acknowledge a subsequent edit to the same key.
        sentEdits.forEach((revision, key) => {
            if (fileName === CLOUD_FILES.KEYBINDS) this.legacyBindingLayouts.delete(key);
            if (revisions?.get(key) !== revision) {
                if (revision instanceof Map) partial.set(key, revision);
                return;
            }
            edits.delete(key);
            revisions?.delete(key);
            acknowledged.push(key);
        });
        this.settingsManager?.acknowledgePreferenceEdits?.(acknowledged, partial);
        if (edits.size === 0) {
            this.localEdits.delete(fileName);
            this.localEditRevisions.delete(fileName);
        }
    }

    async _mergeUnlocksFromCloud() {
        if (this.backgroundSyncStopped) return;
        const response = await steamService.cloudRead(CLOUD_FILES.UNLOCKS);
        if (this.backgroundSyncStopped) return;
        if (!response?.supported || response.success === false || !response.data) return;
        const incoming = safeParse(response.data);
        if (!incoming) return;
        // Apply against the LIVE collection after the asynchronous read. A
        // local award made during that read is unioned, never replaced by the
        // stale read snapshot. applyCloudData writes synchronously and notifies
        // existing UI owners only after durable storage succeeds.
        if (!this.themeCollection.applyCloudData(incoming)) return;
        // Export at flush time, using the uploader's existing pending/in-flight
        // guards so grants or seen changes during hashing/upload stay queued.
        await this.queueUpload(CLOUD_FILES.UNLOCKS, { flush: true });
    }

    /**
     * Merges the remote scores or stats into the local store, as the unlocks
     * and Odyssey uploads do, so the upload that follows keeps them. Both
     * merges are idempotent: scores are a deduplicated union, stats keep the
     * larger snapshot.
     */
    _usesGenerations() {
        return Boolean(steamService.records?.owner && steamService.cloudList);
    }

    _confirmBaseline(name, data) {
        const base = data?.stats?.recordBook?.steamBase;
        if (name === CLOUD_FILES.STATS && base && steamService.records) steamService.records.baselineConfirmed = JSON.stringify(base);
    }

    _recordsReady() {
        if (this.disposed || !steamService.records || steamService.records.onBaseline !== this.onBaseline) return;
        steamService.records.cloudOwner = steamService.records.owner;
        steamService.records.flush();
    }

    _quarantine(fileName, raw) {
        try {
            localStorage.setItem(`steam-recovery/${fileName}/${fallbackHash(String(raw))}`, String(raw));
        } catch {
            // The original Cloud file is still available if local storage is full.
        }
        this.cloudIssue = `Cloud recovery needed for ${fileName}`;
    }

    _newerCloudData(name, data) {
        if (!data) return false;
        if (name === CLOUD_FILES.HIGHSCORES || name === CLOUD_FILES.STATS) {
            return !supportedRecordMetadata(data) || !supportedRecordMetadata(data.stats);
        }
        if (name === CLOUD_FILES.ODYSSEY) {
            // A bad reset stamp can fall back to an older generation. An unknown
            // schema must stop rotation before any slot can be reused.
            return !supportedOdysseySchema(data);
        }
        return Number(data.version) > 1 || Number(data.schemaVersion) > 1
            || Number((data.stats ?? data).recordBook?.version) > 1;
    }

    async _readOrRecover(fileName, raw) {
        try {
            if ([CLOUD_FILES.HIGHSCORES, CLOUD_FILES.STATS].includes(fileName)) return this._validated(fileName, raw);
            const data = safeParse(raw);
            if (!data || this._newerCloudData(fileName, data)) throw new Error('Incompatible Cloud file');
            return data;
        } catch (error) {
            this._quarantine(fileName, raw);
            if (this.generations.restoredFiles.has(fileName) && !this._newerCloudData(fileName, safeParse(raw))) {
                await this.queueUpload(fileName, { flush: true });
            }
            return null;
        }
    }

    _validated(fileName, raw) {
        if (raw == null) throw new Error('Missing Cloud file');
        const doc = safeParse(raw);
        let valid = isRecord(doc) && !this._newerCloudData(fileName, doc) && (!doc.version || doc.version === 1);
        if (fileName === CLOUD_FILES.MANIFEST) valid = valid && (!doc.schemaVersion || doc.schemaVersion === 1) && isRecord(doc.files);
        if (fileName === CLOUD_FILES.HIGHSCORES) {
            const scores = doc?.highScores ?? doc?.scores;
            valid = valid && Array.isArray(scores) && scores.every((r) => isRecord(r) && Number.isFinite(r.score) && r.score >= 0);
        }
        if (fileName === CLOUD_FILES.STATS) {
            const stats = doc?.stats ?? doc;
            const book = stats?.recordBook;
            const counters = ['totalGames', 'totalLines', 'totalScore', 'highestScore', 'highestLevel'];
            valid = valid && isRecord(stats) && counters.some((key) => Number.isSafeInteger(stats[key]))
                && counters.every((key) => stats[key] == null || (Number.isSafeInteger(stats[key]) && stats[key] >= 0))
                && (!book || (book.version === 1 && isRecord(book.runs) && Object.entries(book.runs).every(([id, r]) => validRun(id, r))));
        }
        if (!valid) {
            this._quarantine(fileName, raw);
            throw new Error(`Steam Cloud recovery needed for ${fileName}`);
        }
        return doc;
    }

    async _recoverAwards(fileName, incoming) {
        const owner = steamService.records?.owner;
        if (!owner || !this.highScoreManager) return;
        if (fileName === CLOUD_FILES.ODYSSEY && !supportedOdysseyMetadata(incoming)) return;
        const ids = legacyAwards(fileName, incoming);
        if (!ids.length) return;
        const stats = await this.highScoreManager.getStatistics();
        if (ids.every((id) => stats.recordBook?.earned?.[owner]?.includes(id))) return;
        await this.highScoreManager.importStatistics({ recordBook: { runs: {}, earned: { [owner]: ids } } });
        this.queueUpload(CLOUD_FILES.STATS);
    }

    async _mergeRemoteRecords(fileName) {
        const remote = await steamService.cloudRead(fileName);
        if (!remote?.supported || remote.success === false) {
            throw new Error('Cloud read unavailable');
        }
        // Absent or unreadable: there is nothing left to preserve.
        if (remote.data == null) return;
        let incoming;
        try { incoming = this._validated(fileName, remote.data); } catch (error) {
            // The version we restored is the recovery source for a damaged legacy mirror.
            // A newer schema is always left intact for the version that understands it.
            const doc = safeParse(remote.data);
            if (!this._newerCloudData(fileName, doc) && this.generations.restoredFiles.has(fileName)) return;
            throw error;
        }
        await this._recoverAwards(fileName, incoming);
        if (fileName === CLOUD_FILES.STATS) {
            await this._applyStats(incoming, { merge: true });
            return;
        }
        const local = await this.highScoreManager.exportHighScores(100);
        const merged = this._mergeHighScores(local, incoming.highScores || incoming.scores || []);
        const localKeys = new Set(local.map(scoreKey));
        if (merged.some((entry) => !localKeys.has(scoreKey(entry)))) {
            await this._applyHighScores({ highScores: merged }, { merge: true });
        }
    }

    _captureLocalReadState(fileName) {
        let keys = null;
        if (fileName === CLOUD_FILES.SETTINGS) keys = CLOUD_SETTINGS_KEYS;
        if (fileName === CLOUD_FILES.KEYBINDS) keys = CLOUD_KEYBIND_KEYS;
        return {
            entry: this.manifest.files?.[fileName],
            keys,
            // Snapshot only at a cloud read boundary, never on slider input.
            settings: keys && this.settingsManager
                ? JSON.stringify(pickKeys(this.settingsManager.get(), keys)) : null,
        };
    }

    _flushLiveSettingsBeforeCloudApply(fileName) {
        if (fileName === CLOUD_FILES.SETTINGS || fileName === CLOUD_FILES.KEYBINDS) {
            // Persist live edits before the cloud apply suppresses local events.
            // Even an edit in the OTHER category needs its upload notification;
            // the following emitEvent:false save otherwise absorbs that change.
            this.settingsManager?.flushPendingSave?.();
            // A no-op and a failed write both return false. Only the
            // failure leaves local changes waiting for a durable save.
            return !this.settingsManager?.dirtyKeys?.size && !this.settingsManager?.storageReadBlocked;
        }
        return true;
    }

    _hasLocalChangesSinceRead(fileName, snapshot) {
        if (this.pendingUploads.has(fileName) || this.uploadingEntries.has(fileName)
            || this.manifest.files?.[fileName] !== snapshot.entry) return true;
        if (!snapshot.keys || !this.settingsManager) return false;
        if (snapshot.keys.some((key) => this.settingsManager.dirtyKeys?.has(key))) return true;
        return snapshot.settings !== JSON.stringify(pickKeys(this.settingsManager.get(), snapshot.keys));
    }

    async _downloadAndApply(fileName, cloudEntry) {
        if (this.backgroundSyncStopped) return;
        const localSnapshot = this._captureLocalReadState(fileName);
        const response = await steamService.cloudRead(fileName);
        if (this.backgroundSyncStopped) return;
        if (!response?.supported || response.success === false || !response.data) return;

        const parsed = await this._readOrRecover(fileName, response.data);
        if (!parsed) return;
        // Finish hashing before the final guard. A newer acknowledged local
        // upload during this await invalidates the incoming data and manifest.
        const hash = await this._computeHash(response.data);
        if (this.backgroundSyncStopped) return;
        if (!this._flushLiveSettingsBeforeCloudApply(fileName)) return;
        if (this._hasLocalChangesSinceRead(fileName, localSnapshot)) return;

        await this._recoverAwards(fileName, parsed);
        const application = this._applyCloudData(fileName, parsed);
        const appliedSnapshot = this._captureLocalReadState(fileName);
        const applied = await application;
        if (this.backgroundSyncStopped || applied === false) return;
        if (this._hasLocalChangesSinceRead(fileName, appliedSnapshot)) return;
        if ([CLOUD_FILES.ODYSSEY, CLOUD_FILES.HIGHSCORES, CLOUD_FILES.STATS].includes(fileName)) {
            // The disk now holds a union, which can differ from the download.
            // Only a successful upload may acknowledge that union's manifest.
            await this.queueUpload(fileName, { flush: true });
            return;
        }
        const updatedAt = cloudEntry?.updatedAt || this.now();
        this._updateManifestEntry(fileName, { hash, updatedAt, json: response.data });
    }

    async _mergeConflict(fileName) {
        if (this.backgroundSyncStopped) return;
        const localSnapshot = this._captureLocalReadState(fileName);
        const response = await steamService.cloudRead(fileName);
        if (this.backgroundSyncStopped) return;
        if (!response?.supported || response.success === false || !response.data) return;
        const cloudData = await this._readOrRecover(fileName, response.data);
        if (!cloudData) return;
        if (!this._flushLiveSettingsBeforeCloudApply(fileName)) return;
        if (this._hasLocalChangesSinceRead(fileName, localSnapshot)) return;

        const localPayload = await this._buildLocalPayload(fileName);
        if (this.backgroundSyncStopped) return;
        const localData = safeParse(localPayload?.json);
        if (!localPayload || !localData) return;
        if (!this._flushLiveSettingsBeforeCloudApply(fileName)) return;
        if (this._hasLocalChangesSinceRead(fileName, localSnapshot)) return;

        await this._recoverAwards(fileName, cloudData);
        const merged = this._mergeData(fileName, localData, cloudData);
        if (!merged) return;

        if (fileName === CLOUD_FILES.HIGHSCORES) {
            await this._applyHighScores(merged, { merge: true });
        } else if (fileName === CLOUD_FILES.STATS) {
            // A local score write may already be queued after our read snapshot.
            // Keep its counters when the final IndexedDB write acquires the store.
            await this._applyStats(merged, { merge: true });
        } else if (fileName === CLOUD_FILES.ODYSSEY) {
            if (!this._applyOdyssey(merged)) return;
        } else if (fileName === CLOUD_FILES.SETTINGS) {
            if (this._applySettings(merged.settings || merged) === false) return;
        } else if (fileName === CLOUD_FILES.KEYBINDS) {
            if (this._applyKeybinds(merged) === false) return;
        }
        // Only the uploader can acknowledge the exact document it successfully wrote.
        // Its live union may include newer local changes than this merge snapshot.
        if (this.backgroundSyncStopped) return;
        await this.queueUpload(fileName, { flush: true });
    }

    async _applyCloudData(fileName, data) {
        // These imports do not emit local-save events. Suppressing across their
        // asynchronous transactions would discard real settings/mode saves, including quit saves.
        if (fileName === CLOUD_FILES.STILLFALL) {
            if (!validStillfallSave(data)) return false;
            const result = mergeStillfallSolves([...stillfallProgress.solvedIds(), ...data.solved]);
            if (!result) return false;
            stillfallProgress.restore(result.ids);
            return true;
        }
        if (fileName === CLOUD_FILES.HIGHSCORES) return this._applyHighScores(data);
        if (fileName === CLOUD_FILES.STATS) return this._applyStats(data);
        if (fileName === CLOUD_FILES.SETTINGS) return this._applySettings(data.settings || data);
        if (fileName === CLOUD_FILES.KEYBINDS) return this._applyKeybinds(data);
        this.suppressLocalEvents = true;

        try {
            if (fileName === CLOUD_FILES.ODYSSEY) return this._applyOdyssey(data);
            if (fileName === CLOUD_FILES.UNLOCKS) return this.themeCollection?.applyCloudData(data);
        } finally {
            this.suppressLocalEvents = false;
        }
        return undefined;
    }

    _commitPreferences(merged) {
        if (this.settingsManager.applyCloudPreferences) return this.settingsManager.applyCloudPreferences(merged);
        // Older settings adapters notify before the silent save.
        this.suppressLocalEvents = true;
        try {
            this.settingsManager.update(merged, true);
            this.settingsManager.save({ emitEvent: false });
            return true;
        } finally {
            this.suppressLocalEvents = false;
        }
    }

    _applySettings(cloudSettings) {
        if (!this.settingsManager || !cloudSettings) return false;
        const current = this.settingsManager.get();
        const merged = {
            ...current,
            ...cloudSettings,
        };
        if (this.themeCollection && merged.backgroundTheme) {
            const requested = this.themeCollection.getThemeStatus(merged.backgroundTheme).themeId;
            merged.backgroundTheme = this.themeCollection.isUnlocked(requested) ? requested : 'forest';
        }
        if (this.themeCollection) {
            merged.musicTrack = resolveOwnedMusicPreference(merged.musicTrack, this.themeCollection);
        }
        return this._commitPreferences(merged);
    }

    _applyKeybinds(cloudKeybinds) {
        if (!this.settingsManager || !cloudKeybinds) return false;
        const current = this.settingsManager.get();
        const keybinds = cloudKeybinds.keyBindings ? cloudKeybinds : (cloudKeybinds.keybinds || cloudKeybinds);
        const merged = {
            ...current,
            keyBindings: {
                ...current.keyBindings,
                ...(keybinds.keyBindings || {}),
            },
            player2KeyBindings: {
                ...current.player2KeyBindings,
                ...(keybinds.player2KeyBindings || {}),
            },
            serenityKeyBindings: {
                ...current.serenityKeyBindings,
                ...(keybinds.serenityKeyBindings || {}),
            },
            // A copy from a device that predates View as the Hub's button takes its layout here.
            serenityGamepadBindings: {
                ...current.serenityGamepadBindings,
                ...migrateSerenityPadLayout(keybinds.serenityGamepadBindings, keybinds.controllerLayoutVersion),
            },
            controllerLayoutVersion: CONTROLLER_LAYOUT_VERSION,
        };
        for (const key of ['gamepadBindings', 'player2GamepadBindings', 'player3GamepadBindings', 'player4GamepadBindings']) {
            if (isRecord(keybinds[key])) merged[key] = { ...current[key], ...keybinds[key] };
        }
        return this._commitPreferences(merged);
    }

    /** Explicit desktop import. A guest reset has no authority over the account. */
    async importGuestProgress({ odyssey, solved }) {
        if (odyssey != null) {
            const guest = safeParse(odyssey);
            if (!isRecord(guest) || !supportedOdysseyMetadata(guest)) return false;
            if (!this._saveOdysseyUnion(guest, { guestImport: true })) return false;
            this.queueUpload(CLOUD_FILES.ODYSSEY);
        }
        if (solved != null) {
            const data = { version: 1, solved: safeParse(solved) };
            if (!await this._applyCloudData(CLOUD_FILES.STILLFALL, data)) return false;
            this.queueUpload(CLOUD_FILES.STILLFALL);
        }
        return true;
    }

    _applyOdyssey(data) {
        if (!isRecord(data) || !supportedOdysseyMetadata(data)) return false;
        // Cloud data bypasses the usual load path. Resolve its campaign IDs
        // before it can be written or used for the live board.
        migrateOdysseyProgressData(data);
        if (Number(data.version) !== ODYSSEY_SAVE_VERSION) return false;
        return this._saveOdysseyUnion(data);
    }

    _saveOdysseyUnion(data, { guestImport = false } = {}) {
        try {
            const current = this._exportOdyssey();
            if (current === undefined) return false;
            const local = current ?? { version: ODYSSEY_SAVE_VERSION };
            if (guestImport) data.journeyStartedAt = local?.journeyStartedAt ?? null;
            // Validate both sides, including a future local save, before any
            // replacement. Unequal timestamps must preserve completion history.
            const merged = this._mergeOdyssey(local, data);
            if (!merged) return false;
            localStorage.setItem(ODYSSEY_STORAGE_KEY, JSON.stringify(merged));
            // Refresh progress fields only. load() leaves the active attempt,
            // session clock and current-level attempt counter untouched.
            this.getOdysseyState()?.load({ mergedLiveProgress: true });
            this.themeCollection?.reconcileFromOdyssey(merged, { silent: true });
            // The cloud-apply event suppression must not swallow newly recovered
            // ownership when an older device only uploaded Odyssey progress.
            if (this.themeCollection) this.queueUpload(CLOUD_FILES.UNLOCKS);
            return true;
        } catch (err) {
            console.warn('[SteamCloud] Failed to apply Odyssey data:', err.message);
            return false;
        }
    }

    /**
     * Merge in place (merge: true): this device's records keep their replay links, because an
     * import strips them from what it is handed and local records win its de-duplication.
     */
    async _applyHighScores(data, { merge = true } = {}) {
        if (!this.highScoreManager || !data) return;
        const entries = data.highScores || data.scores || [];
        await this.highScoreManager.importHighScores(entries, { merge });
    }

    async _applyStats(data, { merge = true } = {}) {
        if (!this.highScoreManager || !data) return;
        const stats = data.stats || data;
        await this.highScoreManager.importStatistics(stats, { merge });
    }

    _mergeData(fileName, localData, cloudData) {
        if (fileName === CLOUD_FILES.ODYSSEY) {
            return this._mergeOdyssey(localData, cloudData);
        }
        if (fileName === CLOUD_FILES.HIGHSCORES) {
            const localScores = localData.highScores || localData.scores || [];
            const cloudScores = cloudData.highScores || cloudData.scores || [];
            const mergedScores = this._mergeHighScores(localScores, cloudScores);
            return { ...localData, ...cloudData, highScores: mergedScores };
        }
        if (fileName === CLOUD_FILES.STATS) {
            const mergedStats = this._mergeStatistics(localData.stats || localData, cloudData.stats || cloudData);
            return { stats: mergedStats };
        }
        if (fileName === CLOUD_FILES.SETTINGS) {
            const localSettings = localData.settings || localData;
            const cloudSettings = cloudData.settings || cloudData;
            return { version: 1, settings: { ...localSettings, ...cloudSettings } };
        }
        if (fileName === CLOUD_FILES.KEYBINDS) {
            const localKeys = localData.keyBindings ? localData : (localData.keybinds || localData);
            const cloudKeys = cloudData.keyBindings ? cloudData : (cloudData.keybinds || cloudData);
            return {
                version: 1,
                keyBindings: { ...(localKeys.keyBindings || {}), ...(cloudKeys.keyBindings || {}) },
                player2KeyBindings: {
                    ...(localKeys.player2KeyBindings || {}),
                    ...(cloudKeys.player2KeyBindings || {}),
                },
                serenityKeyBindings: {
                    ...(localKeys.serenityKeyBindings || {}),
                    ...(cloudKeys.serenityKeyBindings || {}),
                },
                serenityGamepadBindings: {
                    ...migrateSerenityPadLayout(localKeys.serenityGamepadBindings, localKeys.controllerLayoutVersion),
                    ...migrateSerenityPadLayout(cloudKeys.serenityGamepadBindings, cloudKeys.controllerLayoutVersion),
                },
                ...Object.fromEntries(['gamepadBindings', 'player2GamepadBindings', 'player3GamepadBindings', 'player4GamepadBindings']
                    .filter((key) => localKeys[key] || cloudKeys[key])
                    .map((key) => [key, { ...localKeys[key], ...cloudKeys[key] }])),
                controllerLayoutVersion: CONTROLLER_LAYOUT_VERSION,
            };
        }
        return cloudData;
    }

    _mergeOdysseyCompletions(localCompleted = {}, cloudCompleted = {}, { retired = false } = {}) {
        const entries = retired ? retiredEntries : (records) => [...canonicalOdysseyCompletions(records)];
        const mergedCompleted = Object.fromEntries(entries(localCompleted));

        entries(cloudCompleted).forEach(([levelId, cloudEntry]) => {
            const localEntry = mergedCompleted[levelId] || {};
            const mergedEntry = {
                ...localEntry,
                ...cloudEntry,
                stars: Math.max(localEntry.stars || 0, cloudEntry.stars || 0),
                bestScore: Math.max(localEntry.bestScore || 0, cloudEntry.bestScore || 0),
                bestTime: Math.min(
                    localEntry.bestTime || Number.POSITIVE_INFINITY,
                    cloudEntry.bestTime || Number.POSITIVE_INFINITY,
                ),
                attempts: Math.max(localEntry.attempts || 0, cloudEntry.attempts || 0),
                themeIds: getOdysseyCompletionThemeIds({
                    themeIds: [
                        ...getOdysseyCompletionThemeIds(localEntry),
                        ...getOdysseyCompletionThemeIds(cloudEntry),
                    ],
                }),
            };

            if (!Number.isFinite(mergedEntry.bestTime)) {
                delete mergedEntry.bestTime;
            }

            const localBonuses = localEntry.completedBonuses || [];
            const cloudBonuses = cloudEntry.completedBonuses || [];
            if (localBonuses.length || cloudBonuses.length) {
                const maxLen = Math.max(localBonuses.length, cloudBonuses.length);
                const combined = [];
                for (let i = 0; i < maxLen; i++) {
                    combined[i] = Boolean(localBonuses[i] || cloudBonuses[i]);
                }
                mergedEntry.completedBonuses = combined;
            }

            const localDate = toTimestamp(localEntry.completionDate);
            const cloudDate = toTimestamp(cloudEntry.completionDate);
            if (localDate !== null && cloudDate !== null) {
                mergedEntry.completionDate = new Date(Math.min(localDate, cloudDate)).toISOString();
            } else if (cloudDate !== null) {
                mergedEntry.completionDate = cloudEntry.completionDate;
            } else if (localDate !== null) {
                mergedEntry.completionDate = localEntry.completionDate;
            } else {
                delete mergedEntry.completionDate;
            }

            mergedCompleted[levelId] = mergedEntry;
        });

        return mergedCompleted;
    }

    _mergeOdyssey(localData, cloudData) {
        if (!isRecord(localData) || !isRecord(cloudData)
            || !supportedOdysseyMetadata(localData) || !supportedOdysseyMetadata(cloudData)) return null;
        // Migrate both sides before comparing orb IDs. Otherwise the v1 chapter
        // shift can be applied twice or older clears can unlock a different orb.
        migrateOdysseyProgressData(localData);
        migrateOdysseyProgressData(cloudData);
        if (Number(localData?.version) !== ODYSSEY_SAVE_VERSION
            || Number(cloudData?.version) !== ODYSSEY_SAVE_VERSION) return null;

        // New Journey erased one side. A union would bring the old journey back, so the later
        // journey replaces the earlier whole, on this device and on the player's others.
        const localJourney = journeyStampOf(localData);
        const cloudJourney = journeyStampOf(cloudData);
        if (localJourney !== cloudJourney) {
            const later = localJourney > cloudJourney ? localData : cloudData;
            return {
                ...later,
                unlockedLevels: Array.isArray(later.unlockedLevels) ? later.unlockedLevels : [],
                completedLevels: this._mergeOdysseyCompletions(later.completedLevels),
                retiredCompletions: this._mergeOdysseyCompletions(later.retiredCompletions, {}, { retired: true }),
                statistics: odysseyCounters(later.statistics),
                lastSaveDate: new Date().toISOString(),
            };
        }

        const merged = { ...localData, ...cloudData };
        merged.charms = this._laterCharms(localData, cloudData);
        merged.onboarding = {
            ...localData.onboarding,
            ...cloudData.onboarding,
            arrivalSeen: localData.onboarding?.arrivalSeen === true
                || cloudData.onboarding?.arrivalSeen === true,
        };

        const localUnlocked = new Set(Array.isArray(localData.unlockedLevels) ? localData.unlockedLevels : []);
        const cloudUnlocked = new Set(Array.isArray(cloudData.unlockedLevels) ? cloudData.unlockedLevels : []);
        merged.unlockedLevels = Array.from(new Set([...localUnlocked, ...cloudUnlocked]));

        merged.completedLevels = this._mergeOdysseyCompletions(localData.completedLevels, cloudData.completedLevels);
        merged.retiredCompletions = this._mergeOdysseyCompletions(
            localData.retiredCompletions,
            cloudData.retiredCompletions,
            { retired: true },
        );
        merged.currentChapter = Math.max(localData.currentChapter || 1, cloudData.currentChapter || 1);
        merged.currentLevel = Math.max(localData.currentLevel || 1, cloudData.currentLevel || 1);

        const localStats = odysseyCounters(localData.statistics);
        const cloudStats = odysseyCounters(cloudData.statistics);
        merged.statistics = {
            ...localStats,
            ...cloudStats,
            // These are cumulative snapshots, not deltas. Repeated unions must
            // never count the same saved play session more than once.
            totalPlayTime: Math.max(localStats.totalPlayTime || 0, cloudStats.totalPlayTime || 0),
            totalLinesCleared: Math.max(localStats.totalLinesCleared || 0, cloudStats.totalLinesCleared || 0),
            totalScore: Math.max(localStats.totalScore || 0, cloudStats.totalScore || 0),
            totalAttempts: Math.max(localStats.totalAttempts || 0, cloudStats.totalAttempts || 0),
            highestCombo: Math.max(localStats.highestCombo || 0, cloudStats.highestCombo || 0),
            maxCascadeDepth: Math.max(localStats.maxCascadeDepth || 0, cloudStats.maxCascadeDepth || 0),
            chaptersCompleted: Math.max(localStats.chaptersCompleted || 0, cloudStats.chaptersCompleted || 0),
        };

        merged.statistics.totalStars = this._getTotalStars(merged.completedLevels);
        merged.lastSaveDate = new Date().toISOString();

        return merged;
    }

    /**
     * The charm bag of the side further along. A bag can't be a union (a spent charm would come
     * back), and lastSaveDate can't decide it: every merge restamps a document, stale or not.
     * But found and used only grow within a journey, so the side that has seen more charms is
     * the later one. A tie, as after a fall that only moves the streak, goes to the later save.
     */
    _laterCharms(localData, cloudData) {
        const seen = ({ charms }) => (Number(charms?.found) || 0) + (Number(charms?.used) || 0);
        const lead = seen(localData) - seen(cloudData);
        if (lead !== 0) return lead > 0 ? localData.charms : cloudData.charms;
        const cloudIsLater = (toTimestamp(cloudData.lastSaveDate) ?? 0) > (toTimestamp(localData.lastSaveDate) ?? 0);
        return (cloudIsLater ? cloudData.charms : localData.charms) ?? localData.charms ?? cloudData.charms;
    }

    _mergeHighScores(localScores, cloudScores) {
        const combined = [...localScores, ...cloudScores].map((entry) => ({
            ...entry,
        }));

        const deduped = [];
        const seen = new Set();
        for (const entry of combined) {
            const key = scoreKey(entry);
            if (seen.has(key)) continue;
            seen.add(key);
            deduped.push(entry);
        }

        return keepTopScoresPerMode(deduped);
    }

    _mergeStatistics(localStats, cloudStats) {
        return mergeStatisticsSnapshots(localStats, cloudStats);
    }

    _getTotalStars(completedLevels) {
        return Object.values(completedLevels || {}).reduce((sum, entry) => sum + (entry?.stars || 0), 0);
    }

    async _buildLocalPayload(fileName, {
        includeUpdatedAt = true, updatedAt: queuedAt, forUpload = false,
    } = {}) {
        let payload = null;
        if (WHOLE_DOCUMENTS.has(fileName) && this.settingsManager?.storageReadBlocked) return null;

        if (fileName === CLOUD_FILES.SETTINGS) {
            payload = this._exportSettings({ includeUpdatedAt, forUpload });
        } else if (fileName === CLOUD_FILES.KEYBINDS) {
            payload = this._exportKeybinds({ includeUpdatedAt, forUpload });
        } else if (fileName === CLOUD_FILES.ODYSSEY) {
            payload = this._exportOdyssey();
            if (payload === undefined) {
                if (forUpload) throw new Error('Local Odyssey read failed');
                return undefined;
            }
            if (payload) payload.recordSchema = 1;
        } else if (fileName === CLOUD_FILES.HIGHSCORES) {
            payload = await this._exportHighScores({ includeUpdatedAt });
        } else if (fileName === CLOUD_FILES.STATS) {
            payload = await this._exportStats({ includeUpdatedAt });
            // Do not create a recovery slot that this build cannot reopen.
            if (this._newerCloudData(fileName, payload)) {
                if (forUpload) throw new Error('Unsupported local statistics');
                return null;
            }
        } else if (fileName === CLOUD_FILES.STILLFALL) {
            const saved = readStillfallSolves();
            if (!saved) {
                if (forUpload) throw new Error('Local solves unavailable');
                return null;
            }
            // Stable ordering prevents two devices with different solve orders
            // from taking turns rewriting the same set on every refresh.
            const solved = [...new Set([...saved, ...stillfallProgress.solvedIds()])].sort();
            if (solved.length) payload = { version: 1, solved };
            if (payload && !validStillfallSave(payload)) {
                if (forUpload) throw new Error('Unsupported local solves');
                return null;
            }
        } else if (fileName === CLOUD_FILES.UNLOCKS) {
            payload = this.themeCollection?.exportData() || null;
        } else {
            return null;
        }

        if (!payload) return null;
        if (forUpload && WHOLE_DOCUMENTS.has(fileName)) {
            const previous = safeParse(this.preferenceCopies.get(fileName));
            const batch = this.settingsManager.savedPreferenceEdits?.(preferenceFields(fileName));
            const history = withPreferenceReceipt(previous?.preferenceReceipts, this.legacyPreferences.get(fileName));
            const receipts = withPreferenceReceipt(history, batch);
            if (receipts) payload.preferenceReceipts = receipts;
        }
        if (fileName !== CLOUD_FILES.UNLOCKS && includeUpdatedAt
            && Number.isFinite(queuedAt) && payload.updatedAt !== undefined) {
            payload.updatedAt = queuedAt;
        }

        const json = JSON.stringify(payload);
        const hash = await this._computeHash(json);
        let updatedAt = this._deriveUpdatedAt(fileName, payload);
        if (!Number.isFinite(updatedAt)) {
            updatedAt = includeUpdatedAt ? this.now() : 0;
        }

        return {
            json,
            hash,
            updatedAt,
            size: json.length,
        };
    }

    // The other device can send a world and song before our next unlocks
    // read. Keep the original choices through unrelated uploads. Never use
    // this copy for playback without going through the ownership checks.
    _remoteCollectionChoices() {
        const choices = {};
        if (!this.themeCollection) return choices;
        const doc = safeParse(this.preferenceCopies.get(CLOUD_FILES.SETTINGS));
        const remote = doc?.settings || doc;
        const edits = this.localEdits.get(CLOUD_FILES.SETTINGS);
        for (const key of ['backgroundTheme', 'musicTrack']) {
            if (!edits?.has(key) && typeof remote?.[key] === 'string') choices[key] = remote[key];
        }
        return choices;
    }

    _restoreCollectionChoices(fileName) {
        if (fileName !== CLOUD_FILES.SETTINGS || this.backgroundSyncStopped || !this.themeCollection) return;
        const choices = this._remoteCollectionChoices();
        const current = this.settingsManager?.get();
        if (current && Object.keys(choices).some((key) => choices[key] !== current[key])) {
            this._applySettings(choices);
        }
    }

    _exportSettings({ includeUpdatedAt = true, forUpload = false } = {}) {
        if (!this.settingsManager) return null;
        const settings = (forUpload && this.settingsManager.getSavedSettings?.()) || this.settingsManager.get();
        const filtered = pickKeys(settings, CLOUD_SETTINGS_KEYS);
        if (forUpload) Object.assign(filtered, this._remoteCollectionChoices());
        const payload = {
            version: 1,
            settings: filtered,
        };
        if (includeUpdatedAt) {
            payload.updatedAt = this.now();
        }
        return payload;
    }

    _exportKeybinds({ includeUpdatedAt = true, forUpload = false } = {}) {
        if (!this.settingsManager) return null;
        const settings = (forUpload && this.settingsManager.getSavedSettings?.()) || this.settingsManager.get();
        const filtered = pickKeys(settings, CLOUD_KEYBIND_KEYS);
        const payload = {
            version: 1,
            ...filtered,
        };
        if (includeUpdatedAt) {
            payload.updatedAt = this.now();
        }
        return payload;
    }

    /** null means an absent campaign. An unavailable copy must keep its upload pending. */
    _exportOdyssey() {
        try {
            const raw = localStorage.getItem(ODYSSEY_STORAGE_KEY);
            const disk = raw == null ? null : safeParse(raw);
            if (raw != null && (!isRecord(disk) || !supportedOdysseyMetadata(disk))) return undefined;
            const state = this.getOdysseyState();
            if (!state?.hasUnsavedProgress) return disk;
            const live = state.getSaveData();
            return disk ? (this._mergeOdyssey(disk, live) ?? undefined) : live;
        } catch {
            return undefined;
        }
    }

    async _exportHighScores({ includeUpdatedAt = true } = {}) {
        if (!this.highScoreManager) return null;
        const scores = await this.highScoreManager.exportHighScores(100);
        const payload = {
            version: 1,
            recordSchema: 1,
            highScores: scores,
        };
        if (includeUpdatedAt) {
            payload.updatedAt = this.now();
        }
        return payload;
    }

    async _exportStats({ includeUpdatedAt = true } = {}) {
        if (!this.highScoreManager) return null;
        const stats = await this.highScoreManager.exportStatistics();
        const payload = {
            version: 1,
            stats,
        };
        if (includeUpdatedAt) {
            payload.updatedAt = this.now();
        }
        return payload;
    }

    async _computeHash(json) {
        if (textEncoder && typeof crypto !== 'undefined' && crypto.subtle?.digest) {
            const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(json));
            return Array.from(new Uint8Array(digest))
                .map((b) => b.toString(16).padStart(2, '0'))
                .join('');
        }
        return fallbackHash(json);
    }

    _loadManifest() {
        try {
            const stored = localStorage.getItem(STEAM_STORAGE_KEYS.CLOUD_MANIFEST);
            const parsed = stored ? JSON.parse(stored) : null;
            if (parsed && parsed.files) {
                parsed.deviceId = this.deviceId;
                return parsed;
            }
        } catch (err) {
            // ignore
        }
        return {
            schemaVersion: 1,
            deviceId: this.deviceId,
            updatedAt: 0,
            files: {},
        };
    }

    _saveManifest() {
        try {
            localStorage.setItem(STEAM_STORAGE_KEYS.CLOUD_MANIFEST, JSON.stringify(this.manifest));
        } catch (err) {
            console.warn('[SteamCloud] Failed to save manifest:', err.message);
        }
    }

    // Either an explicit write response or an exact readback of that
    // upload confirms its own hash and timestamp for both indexes.
    _indexUpload(fileName, payload) {
        this._updateManifestEntry(fileName, payload);
        this.manifestUploads.set(fileName, this.manifest.files[fileName]);
    }

    _updateManifestEntry(fileName, payload) {
        if (!this.manifest.files) {
            this.manifest.files = {};
        }
        // `??`, not `||`: a bootstrap entry built from local data of unknown age
        // is 0, so the first sync on a new device downloads the cloud copy
        // instead of replacing it with this device's defaults (audit SCORE-01).
        const updatedAt = payload.updatedAt ?? this.now();
        this.manifest.files[fileName] = {
            updatedAt,
            hash: payload.hash || null,
            size: payload.size || (payload.json ? payload.json.length : undefined),
        };
        this.manifest.updatedAt = Math.max(this.manifest.updatedAt || 0, updatedAt);
        this._saveManifest();
    }

    _uploadManifest() {
        // A refresh and an explicit flush may finish together. Never let a
        // slower index write acknowledge or replace the next batch.
        this.manifestWrite = this.manifestWrite.then(() => this._publishManifest());
        return this.manifestWrite;
    }

    // A confirmed file can be replaced while its index write is pending.
    // Recheck only retries and entries that changed since the last read.
    async _currentIndexEntries(sent, latest, original) {
        let recheck = false;
        const checked = await Promise.all([...sent].map(async ([file, entry]) => {
            const indexed = latest.files[file]?.hash;
            if (indexed === entry.hash) return null;
            if (!this.manifestRetries.has(entry) && indexed === this.cloudManifestSeen.files[file]?.hash) {
                return [file, entry];
            }
            recheck = true;
            const response = await steamService.cloudRead(file);
            if (!response?.supported || response.success === false
                || (response.data == null && !response.missing && !response.success)) {
                throw new Error('Cannot verify pending index entry');
            }
            if (response.data == null || await this._computeHash(response.data) !== entry.hash) return null;
            return [file, entry];
        }));
        if (recheck) {
            const current = await steamService.cloudRead(CLOUD_FILES.MANIFEST);
            if (!current?.supported || current.success === false || current.data !== original) {
                throw new Error('Index changed while verifying files');
            }
        }
        return checked.filter(Boolean);
    }

    async _publishManifest() {
        if (cloudDisabled()) return;
        if (!this.cloudManifestSeen || (this._usesGenerations() && !this.recoveryReadDone)) return;
        if (!this.manifestUploads.size && this.rebuiltManifestSource === undefined) return;
        const sent = new Map(this.manifestUploads);
        try {
            // A device can stay open for hours after its last sync. Publish
            // only confirmed writes over the latest index. Local defaults,
            // failed downloads and cached entries do not own remote files.
            const remote = await steamService.cloudRead(CLOUD_FILES.MANIFEST);
            if (!remote?.supported || remote.success === false) throw new Error('Index unavailable');
            const latest = remote.data == null || remote.data === this.rebuiltManifestSource
                ? this.cloudManifestSeen : this._validated(CLOUD_FILES.MANIFEST, remote.data);
            const entries = await this._currentIndexEntries(sent, latest, remote.data);
            if (entries.length || this.rebuiltManifestSource !== undefined) {
                const manifest = {
                    ...latest,
                    ...this.manifest,
                    updatedAt: Math.max(latest.updatedAt || 0, this.manifest.updatedAt || 0),
                    files: { ...latest.files, ...Object.fromEntries(entries) },
                };
                const result = await steamService.cloudWrite(
                    CLOUD_FILES.MANIFEST,
                    JSON.stringify(manifest),
                    NO_OFFLINE_QUEUE,
                );
                if (!result?.supported || result.success === false || result.queued) throw new Error('Index not saved');
                this.cloudManifestSeen = manifest;
            } else this.cloudManifestSeen = latest;
            this.rebuiltManifestSource = undefined;
            sent.forEach((entry, file) => {
                if (this.manifestUploads.get(file) === entry) this.manifestUploads.delete(file);
            });
            if (this.cloudIssue?.startsWith('Steam Cloud index pending')) this.cloudIssue = null;
        } catch (error) {
            sent.forEach((entry) => this.manifestRetries.add(entry));
            this.cloudIssue = `Steam Cloud index pending. ${error.message}`;
        }
    }

    // Older builds stored pending keys in the upload list alone. Give each
    // such batch a durable identity before sending it for the first time.
    // A restart after a lost response must distinguish it from a new edit.
    _upgradePreferenceList(stored) {
        if (!this.settingsManager?.newPreferenceId) return;
        const batches = new Map();
        let changed = false;
        for (const file of WHOLE_DOCUMENTS) {
            const entry = stored.files[file];
            const keys = entry?.edits?.filter((key) => preferenceFields(file).includes(key));
            if (!keys?.length) continue;
            if (!entry.preferenceId) {
                entry.preferenceId = this.settingsManager.newPreferenceId();
                changed = true;
            }
            const writer = entry.preferenceId;
            const edits = Object.fromEntries(keys.map((key) => [key, writer]));
            batches.set(file, { writer, edits });
        }
        if (changed) localStorage.setItem(STEAM_STORAGE_KEYS.CLOUD_PENDING, JSON.stringify(stored));
        this.legacyPreferences = batches;
    }

    _loadPending() {
        if (this.pendingLoaded) return true;
        const warning = 'Steam Cloud settings pending. Saved changes could not be loaded.';
        try {
            const raw = localStorage.getItem(STEAM_STORAGE_KEYS.CLOUD_PENDING);
            const stored = raw == null ? { files: {} } : safeParse(raw);
            if (!isRecord(stored?.files)
                || (stored.version !== undefined && stored.version !== 1)
                || (stored.schemaVersion !== undefined && stored.schemaVersion !== 1)
                || !Object.values(stored.files).every(validPendingEntry)) {
                throw new Error('Unsupported pending upload list');
            }
            const bindings = stored.files[CLOUD_FILES.KEYBINDS];
            if (bindings?.edits?.some((key) => key.endsWith('Bindings'))) {
                if (localStorage.getItem(LEGACY_BINDINGS_RECEIPT) === JSON.stringify(bindings)) {
                    bindings.edits = bindings.edits.filter((key) => !key.endsWith('Bindings'));
                }
            }
            this._upgradePreferenceList(stored);
            if (bindings) this.legacyBindingEntry = JSON.stringify(bindings);
            const known = new Set(Object.values(CLOUD_FILES));
            Object.entries(stored.files).forEach(([fileName, entry]) => {
                if (!known.has(fileName) || fileName === CLOUD_FILES.MANIFEST) return;
                // Edits can arrive while a failed disk read waits for a retry.
                // Preserve their timestamps and revisions when the disk recovers.
                if (!this.pendingUploads.has(fileName) && !this.uploadingEntries.has(fileName)) {
                    this.pendingUploads.set(fileName, {
                        queuedAt: Number.isFinite(entry.queuedAt) ? entry.queuedAt : this.now(),
                    });
                }
                if (entry.edits?.length) {
                    const edits = this.localEdits.get(fileName) || new Set();
                    entry.edits.forEach((key) => {
                        edits.add(key);
                        if (fileName === CLOUD_FILES.KEYBINDS && key.endsWith('Bindings')) {
                            this.legacyBindingLayouts.add(key);
                        }
                    });
                    this.localEdits.set(fileName, edits);
                }
            });
            this.pendingLoaded = true;
            if (this.cloudIssue === warning) this.cloudIssue = null;
            return true;
        } catch {
            this.cloudIssue = warning;
            return false;
        }
    }

    /** Uploads not yet acknowledged survive a restart; the next session's sync sends them. */
    _savePending() {
        if (!this._loadPending()) return;
        // A Cloud read can confirm the last upload after its response was lost.
        if (!this.pendingUploads.size && !this.uploadingEntries.size
            && this.cloudIssue?.startsWith('Steam Cloud save pending')) this.cloudIssue = null;
        // The profile saves these keys atomically with their values. A second
        // copy in the upload list could replay them after a failed ledger write.
        const profile = new Set(this.settingsManager?.takeStartupEdits?.() || []);
        const files = {};
        new Map([...this.uploadingEntries, ...this.pendingUploads]).forEach((entry, fileName) => {
            const edits = [...(this.localEdits.get(fileName) || [])]
                .filter((key) => !profile.has(key) || this.legacyBindingLayouts.has(key));
            files[fileName] = { queuedAt: entry.queuedAt, edits };
            const legacy = this.legacyPreferences.get(fileName);
            if (legacy && edits.length) files[fileName].preferenceId = legacy.writer;
        });
        try {
            localStorage.setItem(STEAM_STORAGE_KEYS.CLOUD_PENDING, JSON.stringify({ version: 1, files }));
            if (this.legacyBindingLayouts.size) this.legacyBindingEntry = JSON.stringify(files[CLOUD_FILES.KEYBINDS]);
        } catch (err) {
            // Storage full or blocked: the uploads still wait in memory.
        }
    }

    // Each file can acknowledge other pending documents. Visit them in order,
    // stopping on disposal or when recovery explicitly rejects a document.
    async _visitCloudFiles(visit, index = 0) {
        if (this.backgroundSyncStopped) return false;
        if (index === CLOUD_DOCUMENTS.length) return true;
        if (await visit(CLOUD_DOCUMENTS[index]) === false) return false;
        return this._visitCloudFiles(visit, index + 1);
    }

    async _pushAllLocal() {
        await this._visitCloudFiles(async (file) => {
            await (WHOLE_DOCUMENTS.has(file)
                ? this._adoptCloudUnderLocalEdits(file, null)
                : this.queueUpload(file, { flush: true }));
        });
    }

    async _bootstrapLocalManifest() {
        if (this.backgroundSyncStopped || (this.manifest?.files && Object.keys(this.manifest.files).length > 0)) {
            return;
        }

        await this._visitCloudFiles(async (file) => {
            const payload = await this._buildLocalPayload(file, { includeUpdatedAt: false });
            if (!this.backgroundSyncStopped && payload) this._updateManifestEntry(file, payload);
        });
    }

    _deriveUpdatedAt(fileName, payload) {
        if (!payload) return null;
        if (payload.updatedAt && Number.isFinite(payload.updatedAt)) {
            return payload.updatedAt;
        }

        if (fileName === CLOUD_FILES.ODYSSEY) {
            const lastSave = toTimestamp(payload.lastSaveDate);
            if (lastSave) return lastSave;
        }

        if (fileName === CLOUD_FILES.HIGHSCORES) {
            const highScores = payload.highScores || [];
            const maxTs = highScores.reduce((max, entry) => {
                const ts = Number(entry.timestamp || 0);
                return ts > max ? ts : max;
            }, 0);
            if (maxTs) return maxTs;
        }

        return null;
    }

    _loadDeviceId() {
        try {
            const stored = localStorage.getItem(STEAM_STORAGE_KEYS.CLOUD_DEVICE_ID);
            if (stored) return stored;
        } catch (err) {
            // ignore
        }

        let id = null;
        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
            id = crypto.randomUUID();
        } else {
            id = `device-${Math.random().toString(36).slice(2, 10)}`;
        }

        try {
            localStorage.setItem(STEAM_STORAGE_KEYS.CLOUD_DEVICE_ID, id);
        } catch (err) {
            // ignore
        }

        return id;
    }
}

export default SteamCloudSyncManager;
