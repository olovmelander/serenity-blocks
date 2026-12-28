/**
 * @fileoverview High Score Management System for Serenity Blocks
 * Uses IndexedDB to store high scores, game history, and statistics
 */

import { eventBus, EVENTS } from '../events/event-bus.js';
import {
    LEGACY_SCORE_MODE, SCORES_PER_MODE, keepTopScoresPerMode, mergeStatisticsSnapshots,
} from '../core/progression/score-statistics.js';
import { requireSupportedRecordMetadata, validRun } from '../core/progression/record-book.js';
import { openDatabaseOnce } from '../utils/indexed-db-open.js';

/** What a run records besides its score (Infinity): its deepest cascade and its seconds. */
const RUN_DETAILS = ['cascade', 'duration'];

/** The keys of one mode's scores in the (mode, score) index. */
function modeScores(mode) {
    return IDBKeyRange.bound([mode, -Infinity], [mode, Infinity]);
}

export { keepTopScoresPerMode };

/**
 * Scores imported from another device through Steam Cloud (audit SCORE-17). Keep only
 * entries that are scores, with their counters as numbers, so a malformed or hand-edited
 * file cannot reach the records list's markup. The demoId named a replay in the other
 * device's local store, which this one doesn't have: drop it. A local copy of the same
 * score keeps its own, because local records win the de-duplication.
 */
function sanitizeImportedScore(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const score = Number(entry.score);
    if (!Number.isFinite(score) || score < 0) return null;
    const clone = { ...entry, score };
    for (const key of ['lines', 'level', 'timestamp', ...RUN_DETAILS]) {
        if (key in clone) {
            const value = Number(clone[key]);
            if (Number.isFinite(value)) clone[key] = value;
            else delete clone[key];
        }
    }
    delete clone.id;
    delete clone.demoId;
    // The mode ranks the score among its own ('single', 'infinity'); a score from before
    // scores carried their mode, or with anything else there, is Single Player's.
    if (typeof clone.mode !== 'string' || !/^[a-z-]{1,32}$/.test(clone.mode)) clone.mode = LEGACY_SCORE_MODE;
    return clone;
}

/**
 * Manages high scores, game history, and statistics using IndexedDB
 */
export class HighScoreManager {
    constructor() {
        this.db = null;
        this.DB_NAME = 'SerenityBlocksDB';
        this.DB_VERSION = 2;
        this.STORES = {
            HIGH_SCORES: 'highScores',
            STATISTICS: 'statistics',
            GAME_HISTORY: 'gameHistory',
        };
    }

    /**
     * Opens the IndexedDB database once (utils/indexed-db-open.js: concurrent callers share it,
     * and it gives way to a newer version of the game in another tab).
     * @returns {Promise<void>}
     */
    async init() {
        return openDatabaseOnce(this, {
            name: this.DB_NAME,
            version: this.DB_VERSION,
            upgrade: (event) => {
                const db = event.target.result;

                // High Scores Store - sorted by score descending
                if (!db.objectStoreNames.contains(this.STORES.HIGH_SCORES)) {
                    const highScoreStore = db.createObjectStore(this.STORES.HIGH_SCORES, {
                        keyPath: 'id',
                        autoIncrement: true,
                    });
                    highScoreStore.createIndex('score', 'score', { unique: false });
                    highScoreStore.createIndex('timestamp', 'timestamp', { unique: false });
                }

                // Statistics Store - single record with aggregate stats
                if (!db.objectStoreNames.contains(this.STORES.STATISTICS)) {
                    db.createObjectStore(this.STORES.STATISTICS, { keyPath: 'id' });
                }

                // Game History Store - recent games (keep last 50)
                if (!db.objectStoreNames.contains(this.STORES.GAME_HISTORY)) {
                    const historyStore = db.createObjectStore(this.STORES.GAME_HISTORY, {
                        keyPath: 'id',
                        autoIncrement: true,
                    });
                    historyStore.createIndex('timestamp', 'timestamp', { unique: false });
                }

                // v2: scores per mode. Each mode keeps its own top 100, read and ranked through
                // a (mode, score) index. A score saved before scores carried their mode is
                // Single Player's, as in score-statistics.js; it needs the mode to be indexed.
                const scores = event.target.transaction.objectStore(this.STORES.HIGH_SCORES);
                if (!scores.indexNames.contains('mode_score')) {
                    scores.createIndex('mode_score', ['mode', 'score'], { unique: false });
                }
                if (event.oldVersion > 0 && event.oldVersion < 2) {
                    scores.openCursor().onsuccess = (cursorEvent) => {
                        const cursor = cursorEvent.target.result;
                        if (!cursor) return;
                        if (!cursor.value.mode) cursor.update({ ...cursor.value, mode: LEGACY_SCORE_MODE });
                        cursor.continue();
                    };
                }
            },
        });
    }

    // One localStorage key per in-flight result survives a process exit or an IndexedDB
    // transaction abort. Deleting it happens only after the corresponding IDB commit.
    async recoverPendingRuns() {
        try {
            const prefix = 'serenity.pendingRun/';
            const keys = Object.keys(localStorage).filter((key) => key.startsWith(prefix));
            for (const key of keys) {
                try {
                    const item = JSON.parse(localStorage.getItem(key));
                    if (!validRun(item?.runId, item?.receipt)) continue;
                    const commit = item.scoreData
                        ? this.saveScore({ ...item.scoreData, runId: item.runId, receipt: item.receipt })
                        : this.saveCompletion(item.runId, item.receipt);
                    // eslint-disable-next-line no-await-in-loop -- Replay each journal entry in order through its own transaction.
                    await commit;
                } catch (error) {
                    console.warn('[Records] Pending finish retained for recovery:', key, error.message);
                }
            }
        } catch (error) { console.warn('[Records] Local result recovery pending:', error.message); }
    }

    async _journalRun(id, receipt, scoreData, commit) {
        if (!validRun(id, receipt)) return commit();
        const key = `serenity.pendingRun/${id}`;
        try { localStorage.setItem(key, JSON.stringify({ runId: id, receipt, scoreData })); } catch { /* IDB is independently durable. */ }
        const result = await commit();
        try { localStorage.removeItem(key); } catch { /* The receipt makes another replay idempotent. */ }
        return result;
    }

    /**
     * Adds a score (alias for saveScore for backward compatibility)
     * @param {Object} scoreData - Score data to save
     * @returns {Promise<Object>} The saved game record
     */
    async addScore(scoreData) {
        // Get current theme and music track from global managers if not provided
        const theme = scoreData.theme || (window.themeManager?.activeThemeName || 'default');
        const musicTrack = scoreData.musicTrack || (window.soundManager?.currentTrack || 'none');
        const speedMultiplier = scoreData.speedMultiplier || 1.0;
        const demoId = scoreData.demoId || null;

        return this.saveScore({
            ...scoreData,
            theme,
            musicTrack,
            speedMultiplier,
            demoId,
        });
    }

    /**
     * Saves a game score and updates statistics
     * @param {Object} scoreData - Score data to save
     * @param {number} scoreData.score - Final score
     * @param {number} scoreData.lines - Lines cleared
     * @param {number} scoreData.level - Level reached
     * @param {number} scoreData.speedMultiplier - Speed multiplier
     * @param {string} scoreData.theme - Active theme
     * @param {string} scoreData.musicTrack - Music track played
     * @param {number} [scoreData.demoId] - Optional linked demo ID
     * @param {string} [scoreData.mode] - The mode played ('infinity'); Single Player by default
     * @param {number} [scoreData.cascade] - Infinity: the run's deepest cascade
     * @param {number} [scoreData.duration] - Infinity: the run's length in seconds
     * @returns {Promise<Object>} The saved game record
     */
    async saveScore(scoreData) {
        const data = { ...scoreData, timestamp: scoreData.timestamp ?? Date.now() };
        return this._journalRun(data.runId, data.receipt, data, () => this._storeScore(data));
    }

    async _storeScore(scoreData) {
        if (!this.db) await this.init();

        const mode = typeof scoreData.mode === 'string' && scoreData.mode ? scoreData.mode : LEGACY_SCORE_MODE;

        const gameRecord = {
            score: scoreData.score,
            lines: scoreData.lines,
            level: scoreData.level,
            speedMultiplier: scoreData.speedMultiplier,
            theme: scoreData.theme,
            musicTrack: scoreData.musicTrack,
            mode,
            timestamp: scoreData.timestamp,
            ...(scoreData.runId ? { runId: scoreData.runId } : {}),
        };

        // Include demoId if provided (links to saved demo for replay)
        if (scoreData.demoId) {
            gameRecord.demoId = scoreData.demoId;
        }
        RUN_DETAILS.forEach((key) => {
            const value = Number(scoreData[key]);
            if (Number.isFinite(value) && value > 0) gameRecord[key] = value;
        });

        // Store, trim and aggregate in the same transaction. Concurrent saves
        // serialize their statistics reads and no partial game survives failure.
        let inserted = false;
        await new Promise((resolve, reject) => {
            const transaction = this.db.transaction(Object.values(this.STORES), 'readwrite');
            let failure = null;
            const abort = (error) => {
                failure = error;
                transaction.abort();
            };
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(failure || transaction.error || new Error('Score save aborted'));
            transaction.onerror = (event) => {
                failure = failure || event.target.error || transaction.error;
            };
            try {
                const scores = transaction.objectStore(this.STORES.HIGH_SCORES);
                const history = transaction.objectStore(this.STORES.GAME_HISTORY);
                const statistics = transaction.objectStore(this.STORES.STATISTICS);
                const request = statistics.get('stats');
                request.onsuccess = () => {
                    try {
                        const existing = request.result;
                        // Even a matching ID is not a receipt we can acknowledge in a newer format.
                        requireSupportedRecordMetadata(existing);
                        const id = scoreData.runId || crypto.randomUUID();
                        if (existing?.recordBook?.runs?.[id]) return;
                        const receipt = scoreData.receipt || {
                            mode,
                            score: gameRecord.score,
                            lines: gameRecord.lines,
                            level: gameRecord.level,
                            duration: gameRecord.duration || 0,
                            cascade: gameRecord.cascade || 0,
                            owner: null,
                        };
                        if (!validRun(id, receipt)) throw new Error('Invalid finished run');
                        gameRecord.runId = id;
                        scores.add(gameRecord);
                        history.add(gameRecord);
                        this._trimStore(scores, 'mode_score', SCORES_PER_MODE, modeScores(mode));
                        this._trimStore(history, 'timestamp', 50);
                        const stats = mergeStatisticsSnapshots(existing, { recordBook: { runs: { [id]: receipt } } });
                        statistics.put(stats);
                        inserted = true;
                    } catch (error) {
                        abort(error);
                    }
                };
            } catch (error) {
                abort(error);
            }
        });

        if (inserted) {
            eventBus.emit(EVENTS.HIGH_SCORE_SAVED, {
                record: gameRecord,
                source: 'local',
            });
        }

        return gameRecord;
    }

    /**
     * Retrieves top scores, of every mode or of one
     * @param {number} limit - Number of top scores to retrieve
     * @param {{ mode?: string|null }} [options] - Only this mode's scores ('single', 'infinity')
     * @returns {Promise<Array<Object>>} Array of top scores
     */
    async getTopScores(limit = 10, { mode = null } = {}) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.HIGH_SCORES], 'readonly');
            const store = transaction.objectStore(this.STORES.HIGH_SCORES);
            // Descending order; one mode's scores through the (mode, score) index.
            const request = mode
                ? store.index('mode_score').openCursor(modeScores(mode), 'prev')
                : store.index('score').openCursor(null, 'prev');

            const scores = [];
            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor && scores.length < limit) {
                    scores.push(cursor.value);
                    cursor.continue();
                } else {
                    resolve(scores);
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Retrieves aggregate statistics
     * @returns {Promise<Object>} Statistics object
     */
    async getStatistics() {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.STATISTICS], 'readonly');
            const store = transaction.objectStore(this.STORES.STATISTICS);
            const request = store.get('stats');

            request.onsuccess = () => {
                const stats = request.result || {
                    id: 'stats',
                    totalGames: 0,
                    totalScore: 0,
                    totalLines: 0,
                    highestScore: 0,
                    highestLevel: 0,
                    bestScorePerLevel: {},
                };
                resolve(stats);
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Retrieves game history
     * @param {number} limit - Number of recent games to retrieve
     * @returns {Promise<Array<Object>>} Array of recent games
     */
    async getGameHistory(limit = 20) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.GAME_HISTORY], 'readonly');
            const store = transaction.objectStore(this.STORES.GAME_HISTORY);
            const index = store.index('timestamp');
            const request = index.openCursor(null, 'prev'); // Most recent first

            const history = [];
            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor && history.length < limit) {
                    history.push(cursor.value);
                    cursor.continue();
                } else {
                    resolve(history);
                }
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Gets the rank of a score among all scores, or among one mode's
     * @param {number} score - Score to rank
     * @param {{ mode?: string|null }} [options] - Rank among this mode's scores only
     * @returns {Promise<number>} Rank (1-based)
     */
    async getRank(score, { mode = null } = {}) {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.HIGH_SCORES], 'readonly');
            const store = transaction.objectStore(this.STORES.HIGH_SCORES);
            // One more than the scores above it.
            const request = mode
                ? store.index('mode_score').count(IDBKeyRange.bound([mode, score], [mode, Infinity], true))
                : store.index('score').count(IDBKeyRange.lowerBound(score, true));
            request.onsuccess = () => resolve(request.result + 1);
            request.onerror = () => reject(request.error);
        });
    }

    /** Every saved score, any mode, in store order. */
    async getAllScores() {
        if (!this.db) await this.init();

        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.HIGH_SCORES], 'readonly');
            const request = transaction.objectStore(this.STORES.HIGH_SCORES).getAll();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        });
    }

    // Private helper methods

    /**
     * Trims a store inside its caller's transaction without reading retained values.
     * @private
     */
    _trimStore(store, indexName, limit, range = null) {
        const request = store.index(indexName).openKeyCursor(range, 'prev');
        let skippedRetained = false;
        request.onsuccess = (event) => {
            const cursor = event.target.result;
            if (!cursor) return;
            if (!skippedRetained && limit > 0) {
                skippedRetained = true;
                cursor.advance(limit);
                return;
            }
            // An index key cursor cannot delete; delete by its primary key so
            // tied scores/timestamps retain the existing descending ID order.
            store.delete(cursor.primaryKey);
            cursor.continue();
        };
    }

    // ============================================================
    // Cloud Sync Helpers
    // ============================================================

    async exportHighScores(limit = SCORES_PER_MODE) {
        const scores = keepTopScoresPerMode(await this.getAllScores(), limit);
        return scores.map((entry) => {
            const clone = { ...entry };
            delete clone.id;
            delete clone.demoId;
            return clone;
        });
    }

    async saveCompletion(id, receipt) {
        if (!validRun(id, receipt)) throw new Error('Invalid finished run');
        await this._journalRun(id, receipt, null, () => this.importStatistics({ recordBook: { runs: { [id]: receipt } } }));
        eventBus.emit(EVENTS.HIGH_SCORE_SAVED, { source: 'local', record: { runId: id, mode: receipt.mode } });
    }

    async exportStatistics() {
        return this.getStatistics();
    }

    async importHighScores(entries = [], { merge = true } = {}) {
        if (!this.db) await this.init();
        const incoming = (Array.isArray(entries) ? entries : []).map(sanitizeImportedScore).filter(Boolean);

        // Read, merge and replace under one write lock: a local score saved during
        // a separate readonly snapshot could otherwise be erased by the replacement.
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.HIGH_SCORES], 'readwrite');
            let count = 0;
            let failure = null;
            transaction.oncomplete = () => resolve(count);
            transaction.onabort = () => reject(failure || transaction.error || new Error('High score import aborted'));
            transaction.onerror = (event) => {
                failure = failure || event.target.error || transaction.error;
            };
            const abort = (error) => {
                failure = error;
                transaction.abort();
                reject(error);
            };
            try {
                const store = transaction.objectStore(this.STORES.HIGH_SCORES);
                const write = (existing) => {
                    try {
                        const deduped = [];
                        const seen = new Set();
                        for (const entry of [...existing, ...incoming]) {
                            const key = entry.runId || [
                                entry.mode || LEGACY_SCORE_MODE,
                                entry.score ?? 0,
                                entry.lines ?? 0,
                                entry.level ?? 0,
                                entry.timestamp ?? 0,
                            ].join('|');
                            if (seen.has(key)) continue;
                            seen.add(key);
                            const clone = { ...entry };
                            delete clone.id;
                            deduped.push(clone);
                        }
                        const trimmed = keepTopScoresPerMode(deduped);
                        count = trimmed.length;
                        store.clear();
                        for (const entry of trimmed) store.add(entry);
                    } catch (error) {
                        abort(error);
                    }
                };
                if (merge) {
                    const request = store.getAll();
                    request.onsuccess = () => write(request.result || []);
                } else {
                    write([]);
                }
            } catch (error) {
                abort(error);
            }
        });
    }

    async importStatistics(statistics = {}, { merge = true } = {}) {
        if (!this.db) await this.init();
        const incoming = statistics || {};

        // Both records are snapshots of the same lifetime history, so a merge
        // keeps the larger counters (see score-statistics.js). Read, merge and
        // write in one transaction so a game saved meanwhile is never
        // overwritten, and resolve only once the write has committed.
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([this.STORES.STATISTICS], 'readwrite');
            const store = transaction.objectStore(this.STORES.STATISTICS);
            let merged = null;
            let failure = null;
            const write = (stored) => {
                try {
                    requireSupportedRecordMetadata(stored);
                    requireSupportedRecordMetadata(incoming);
                    merged = mergeStatisticsSnapshots(stored, incoming);
                    store.put(merged);
                } catch (error) {
                    failure = error;
                    transaction.abort();
                }
            };
            transaction.oncomplete = () => resolve(merged);
            transaction.onabort = () => reject(failure || transaction.error || new Error('Statistics import aborted'));
            if (!merge) {
                write(null);
                return;
            }
            const request = store.get('stats');
            request.onsuccess = () => write(request.result);
        });
    }

    async _clearStore(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }
}
