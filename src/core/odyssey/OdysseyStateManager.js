/**
 * @fileoverview OdysseyStateManager - Manages Odyssey Mode progression and persistence
 *
 * Handles:
 * - Level unlock tracking
 * - Completion status and star ratings
 * - Statistics aggregation
 * - Save/load to localStorage
 */

import { eventBus, EVENTS } from '../../events/event-bus.js';
import { getLevelRegistry } from './LevelRegistry.js';
import {
    ODYSSEY_SAVE_VERSION, getOdysseyCompletionThemeIds, snapshotLegacyOdysseyThemes, migrateV3OdysseyCampaign,
    migrateV4OdysseyCampaign, canonicalOdysseyCompletions, supportedOdysseyMetadata, supportedOdysseySchema,
} from './odyssey-progress-schema.js';
import {
    claimOdysseyPity, createOdysseyCharmState, dropOdysseyCharms, normalizeOdysseyCharmState, odysseyCharmBagEntries,
    odysseyCharmBagTotal, odysseyCharmCount, odysseyCharmsMet, odysseyCharmsNewlyMet, recordOdysseyCharmFall,
    serializeOdysseyCharmState, spendOdysseyCharm,
} from './odyssey-charm-bag.js';

const STORAGE_KEY = 'serenityBlocks_odysseyProgress';
// v2 (2026-08-15, space lengthening): chapter 6 grew 36-44 → 36-48, so every level
// id ≥ 42 shifted +4 (the Event Horizon finale trilogy became 46-48; old ch7/ch8
// 45-55 became 49-59). v1 saves must renumber or a finished-the-game save silently
// re-points mid-ch7 — every id in a 55-level v1 save is still "valid" in a 59-level
// world, so the version gate is load-bearing, not advisory.
const V2_SHIFT_FROM_ID = 42;
const V2_SHIFT = 4;
const isRecord = (value) => value && typeof value === 'object' && !Array.isArray(value);

/**
 * Migrate a raw odyssey progress document IN PLACE to the current save version and
 * return it. Pure data-shape work (no registry access) so the Steam cloud-sync layer
 * can migrate cloud documents BEFORE merging them — merging a v1 document by raw id
 * would alias old ch7 arrivals onto the new ch6 levels (false unlocks, kept stars).
 */
export function migrateOdysseyProgressData(data) {
    if (!data || typeof data !== 'object') return data;
    if (!supportedOdysseySchema(data)) return data;
    const version = Number(data.version ?? 1);
    if (version >= ODYSSEY_SAVE_VERSION) return data;

    data.completedLevels = Object.fromEntries(canonicalOdysseyCompletions(data.completedLevels));
    if (version < 2) {
        const shiftId = (id) => {
            const numeric = Number(id);
            if (!Number.isFinite(numeric)) return numeric;
            return numeric >= V2_SHIFT_FROM_ID ? numeric + V2_SHIFT : numeric;
        };
        if (Array.isArray(data.unlockedLevels)) {
            // Numeric ids in the array form.
            data.unlockedLevels = data.unlockedLevels.map(shiftId);
        }
        if (isRecord(data.completedLevels)) {
            // STRING keys in the map form — the type asymmetry is the trap here.
            const migrated = {};
            Object.entries(data.completedLevels).forEach(([key, value]) => {
                migrated[String(shiftId(key))] = value;
            });
            data.completedLevels = migrated;
        }
        if (Number.isFinite(Number(data.currentLevel))) {
            data.currentLevel = shiftId(data.currentLevel);
        }
    }

    if (version < 3) snapshotLegacyOdysseyThemes(data);
    if (version < 4) migrateV3OdysseyCampaign(data);
    if (version < 5) migrateV4OdysseyCampaign(data);
    data.version = ODYSSEY_SAVE_VERSION;
    return data;
}

/**
 * @typedef {Object} LevelCompletion
 * @property {number} stars - Star rating (0-3)
 * @property {number} bestScore - Highest score achieved
 * @property {number} bestTime - Fastest completion time (seconds)
 * @property {boolean[]} completedBonuses - Which bonus objectives were completed
 * @property {string} completionDate - ISO date string of first completion
 * @property {number} attempts - Number of attempts
 */

/**
 * @typedef {Object} OdysseyStatistics
 * @property {number} totalPlayTime - Total time spent in Odyssey Mode (seconds)
 * @property {number} totalAttempts - Cumulative level attempts (completions + failures)
 * @property {number} totalLinesCleared - Cumulative lines cleared
 * @property {number} totalScore - Cumulative score
 * @property {number} highestCombo - Best combo achieved
 * @property {number} maxCascadeDepth - Deepest cascade achieved
 * @property {number} chaptersCompleted - Number of chapters fully completed
 * @property {number} totalStars - Sum of all stars earned
 */

export class OdysseyStateManager {
    constructor({ levelRegistry = getLevelRegistry() } = {}) {
        this.levelRegistry = levelRegistry;

        // Current position in odyssey
        this.currentChapter = 1;
        this.currentLevel = 1;

        // Progression tracking
        this.unlockedLevels = new Set([1]); // Level 1 always unlocked
        this.completedLevels = new Map(); // levelId → LevelCompletion
        this.retiredCompletions = {}; // Stable retired identity → historical completion
        // When New Journey last erased this save. Steam Cloud merges progress as a union, which
        // would bring an erased journey back, so the later journey replaces the earlier whole.
        this.journeyStartedAt = null;

        // Onboarding marks travel with the journey; a new journey starts them over
        this.onboarding = { arrivalSeen: false };
        // Charms: found by clearing orbs, kept in a capped bag for the journey, spent during an orb
        this.charms = createOdysseyCharmState();

        // Statistics
        this.statistics = {
            totalPlayTime: 0,
            totalAttempts: 0,
            totalLinesCleared: 0,
            totalScore: 0,
            highestCombo: 0,
            maxCascadeDepth: 0,
            chaptersCompleted: 0,
            totalStars: 0,
        };

        // Session tracking (not persisted)
        this.sessionStartTime = null;
        this.currentLevelAttempts = 0;
        this.unsupportedSaveVersion = false;
        this.hasUnsavedProgress = false;

        // Load saved progress
        this.load();
    }

    // =============================
    // Persistence
    // =============================

    /**
     * Save progress to localStorage
     */
    getSaveData() {
        return {
            version: ODYSSEY_SAVE_VERSION,
            currentChapter: this.currentChapter,
            currentLevel: this.currentLevel,
            unlockedLevels: Array.from(this.unlockedLevels),
            completedLevels: Object.fromEntries(this.completedLevels),
            retiredCompletions: { ...this.retiredCompletions },
            journeyStartedAt: this.journeyStartedAt,
            statistics: { ...this.statistics },
            onboarding: { ...this.onboarding },
            charms: serializeOdysseyCharmState(this.charms),
            lastSaveDate: new Date().toISOString(),
        };
    }

    save({ emitEvent = true } = {}) {
        if (this.unsupportedSaveVersion || this.saveBlockedByReadError) return false;
        const saveData = this.getSaveData();

        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
            this.hasUnsavedProgress = false;
            console.log('[OdysseyState] Progress saved successfully');
            if (emitEvent) {
                eventBus.emit(EVENTS.ODYSSEY_SAVED, {
                    data: saveData,
                    source: 'local',
                });
            }
            return true;
        } catch (error) {
            this.hasUnsavedProgress = true;
            console.error('[OdysseyState] Failed to save progress:', error);
            return false;
        }
    }

    /**
     * Load progress from localStorage
     */
    load({ mergedLiveProgress = false } = {}) {
        // Mode re-entry must not reload an older disk copy over a failed save.
        // A successful Cloud union already includes the live progress.
        if (this.hasUnsavedProgress && !mergedLiveProgress) return false;
        let savedData = null;
        this.unreadableSaveKey = null;
        this.saveBlockedByReadError = false;
        this.readUnavailable = false;
        this.unreadableSaveNoticed = false;
        try {
            savedData = localStorage.getItem(STORAGE_KEY);
            if (savedData === null) {
                this.unsupportedSaveVersion = false;
                console.log('[OdysseyState] No saved progress found, starting fresh');
                return false;
            }

            const data = JSON.parse(savedData);
            if (!isRecord(data)) throw new Error('Odyssey save must be an object');
            if (!supportedOdysseyMetadata(data)) {
                this.unsupportedSaveVersion = true;
                return false;
            }
            this.unsupportedSaveVersion = false;

            // Migrations can move a clear into the archive. Count both sides
            // before any in-place repair can discard an unreadable record.
            const malformed = (data.completedLevels !== undefined && !isRecord(data.completedLevels))
                || (data.retiredCompletions !== undefined && !isRecord(data.retiredCompletions))
                || (data.unlockedLevels !== undefined && !Array.isArray(data.unlockedLevels));
            const savedClears = malformed ? 0 : Object.keys(data.completedLevels ?? {}).length
                + Object.keys(data.retiredCompletions ?? {}).length;

            // Version migration if needed
            if (data.version !== ODYSSEY_SAVE_VERSION) {
                console.log(`[OdysseyState] Migrating save from v${data.version} to v${ODYSSEY_SAVE_VERSION}`);
                this.migrateSaveData(data);
            }

            // Restore state
            this.currentChapter = data.currentChapter || 1;
            this.currentLevel = data.currentLevel || 1;
            this.unlockedLevels = new Set(Array.isArray(data.unlockedLevels) ? data.unlockedLevels : [1]);
            this.completedLevels = new Map(Object.entries(isRecord(data.completedLevels) ? data.completedLevels : {}));
            this.retiredCompletions = isRecord(data.retiredCompletions) ? { ...data.retiredCompletions } : {};
            this.journeyStartedAt = typeof data.journeyStartedAt === 'string' ? data.journeyStartedAt : null;
            this.statistics = { ...this.statistics, ...data.statistics };
            Object.entries(this.statistics).forEach(([key, value]) => {
                if (!Number.isFinite(value) || value < 0) this.statistics[key] = 0;
            });
            this.onboarding = { arrivalSeen: data.onboarding?.arrivalSeen === true };
            this.charms = normalizeOdysseyCharmState(data.charms);
            this._normalizeProgressState();
            if (malformed || this.completedLevels.size + Object.keys(this.retiredCompletions).length < savedClears) {
                this._keepUnreadableSave(savedData);
            }
            this.hasUnsavedProgress = false;

            console.log('[OdysseyState] Progress loaded successfully');
            console.log(`[OdysseyState] Current: Chapter ${this.currentChapter}, Level ${this.currentLevel}`);
            console.log(`[OdysseyState] Unlocked levels: ${this.unlockedLevels.size}`);
            console.log(`[OdysseyState] Completed levels: ${this.completedLevels.size}`);

            return true;
        } catch (error) {
            console.error('[OdysseyState] Failed to load progress:', error);
            this._keepUnreadableSave(savedData);
            this.readUnavailable = savedData === null;
            return false;
        }
    }

    /**
     * Protect the original before autosave can replace it with a fresh or
     * partially recovered journey. Re-entry can encounter the same bytes again.
     * @param {string|null} savedData
     * @private
     */
    _keepUnreadableSave(savedData) {
        this.saveBlockedByReadError = true;
        if (typeof savedData !== 'string') return;
        try {
            // Numbered slots survive clock changes and repeated loads in one millisecond.
            let slot = 1;
            let key;
            let previous;
            do {
                key = `${STORAGE_KEY}.unreadable-${slot}`;
                previous = localStorage.getItem(key);
                slot += 1;
            } while (previous != null && previous !== savedData);
            if (previous == null) localStorage.setItem(key, savedData);
            this.unreadableSaveKey = key;
            this.saveBlockedByReadError = false;
        } catch (error) {
            console.error('[OdysseyState] Could not keep the unreadable save:', error);
        }
    }

    /**
     * Migrate save data from older versions
     * @param {Object} data - Old save data
     */
    migrateSaveData(data) {
        migrateOdysseyProgressData(data);
        console.log('[OdysseyState] Migration complete');
    }

    _normalizeProgressState() {
        const totalLevels = this.levelRegistry.getTotalLevels();

        this.unlockedLevels = new Set(
            [...this.unlockedLevels]
                .map((levelId) => Number(levelId))
                .filter((levelId) => Number.isInteger(levelId) && levelId >= 1 && levelId <= totalLevels),
        );
        // The first orb is always playable, including on a sparse save.
        this.unlockedLevels.add(1);

        this.completedLevels = canonicalOdysseyCompletions(this.completedLevels, totalLevels);

        // Every cleared orb is open and opens the next, whatever the save says. A v4 player who
        // had beaten a chapter's duel kept it cleared when it moved to the chapter's end, but
        // not the unlock its old slot gave: the next chapter stayed shut behind a rival already
        // beaten (audit 2026-10-18). Any other gap a save carries closes the same way.
        this.completedLevels.forEach((_, levelKey) => {
            const levelId = Number(levelKey);
            this.unlockedLevels.add(levelId);
            const next = this.levelRegistry.getNextLevel(levelId);
            if (next) this.unlockedLevels.add(next.id);
        });

        this.currentLevel = Math.min(totalLevels, this._frontierLevelId());
        this.currentChapter = this.levelRegistry.getLevel(this.currentLevel)?.chapter || 1;
        this.statistics.totalStars = this.getTotalStars();
        this.statistics.chaptersCompleted = this.getCompletedChapterCount();
    }

    /**
     * Where the journey stands: the first open orb not yet cleared, else the furthest open one.
     * (The furthest open orb alone pointed the navigator and End at a migrated duel while the
     * map's glow sat on the orb the player actually had left to clear.)
     * @returns {number}
     */
    _frontierLevelId() {
        const open = [...this.unlockedLevels].sort((left, right) => left - right);
        return open.find((levelId) => !this.isLevelCompleted(levelId)) ?? open[open.length - 1] ?? 1;
    }

    /**
     * Replace the journey in one write. Explicit confirmation allows starting
     * over from a damaged profile even when there was no room for a backup.
     * @returns {boolean} Whether the new journey was persisted.
     */
    reset() {
        if (this.unsupportedSaveVersion || this.readUnavailable) return false;
        // A reset must follow the one this device observed, even with clock skew.
        const previousTime = this.journeyStartedAt ? Date.parse(this.journeyStartedAt) : 0;
        const start = new Date(Math.max(Date.now(), previousTime + 1));
        if (!Number.isFinite(start.getTime()) || start.getUTCFullYear() > 9999) return false;
        // All progress containers below are replaced, preserving their original
        // references for the map and session if storage is full.
        const previous = { ...this };
        this.saveBlockedByReadError = false;
        this.unreadableSaveKey = null;
        this.currentChapter = 1;
        this.currentLevel = 1;
        this.unlockedLevels = new Set([1]);
        this.completedLevels = new Map();
        this.retiredCompletions = {};
        this.journeyStartedAt = start.toISOString();
        this.onboarding = { arrivalSeen: false };
        this.charms = createOdysseyCharmState();
        this._charmsToShow = null;
        this.statistics = {
            totalPlayTime: 0,
            totalAttempts: 0,
            totalLinesCleared: 0,
            totalScore: 0,
            highestCombo: 0,
            maxCascadeDepth: 0,
            chaptersCompleted: 0,
            totalStars: 0,
        };

        if (this.save()) return true;
        Object.assign(this, previous);
        return false;
    }

    // =============================
    // Level Progression
    // =============================

    /** A journey with nothing played yet: no orb cleared and no attempt recorded. */
    isFreshJourney() {
        return this.completedLevels.size === 0 && (this.statistics.totalAttempts || 0) === 0;
    }

    /** Whether the Chapter 1 arrival has already welcomed this journey. */
    hasSeenArrival() {
        return this.onboarding?.arrivalSeen === true;
    }

    /**
     * Remember the welcome. The mark travels with the next save (an orb's result, the session's
     * end), so a read-only experimental session never writes the campaign file for it.
     */
    markArrivalSeen() {
        if (this.hasSeenArrival()) return;
        this.onboarding = { ...this.onboarding, arrivalSeen: true };
    }

    /**
     * Check if a level is unlocked
     * @param {number} levelId
     * @returns {boolean}
     */
    isLevelUnlocked(levelId) {
        return this.unlockedLevels.has(levelId);
    }

    /**
     * Check if a level is completed
     * @param {number} levelId
     * @returns {boolean}
     */
    isLevelCompleted(levelId) {
        return this.completedLevels.has(String(levelId));
    }

    /**
     * Get completion data for a level
     * @param {number} levelId
     * @returns {LevelCompletion|null}
     */
    getLevelCompletion(levelId) {
        return this.completedLevels.get(String(levelId)) || null;
    }

    /**
     * Get star count for a level
     * @param {number} levelId
     * @returns {number} 0-3 stars
     */
    getLevelStars(levelId) {
        const completion = this.getLevelCompletion(levelId);
        return completion ? completion.stars : 0;
    }

    /**
     * Unlock a level
     * @param {number} levelId
     */
    unlockLevel(levelId) {
        if (!this.unlockedLevels.has(levelId)) {
            this.unlockedLevels.add(levelId);
            console.log(`[OdysseyState] Level ${levelId} unlocked`);
            this.save();
        }
    }

    /**
     * Record a level completion
     * @param {number} levelId
     * @param {Object} results - Level completion results
     * @param {number} results.score - Final score
     * @param {number} results.time - Completion time in seconds
     * @param {number} results.lines - Lines cleared
     * @param {number} results.stars - Star rating (1-3)
     * @param {boolean[]} results.bonuses - Bonus objectives completed
     * @param {number} results.combo - Highest combo
     * @param {number} results.maxCascadeDepth - Deepest cascade
     * @param {number} [results.cascadeDepth] - Legacy alias for deepest cascade
     */
    completeLevel(levelId, results, { themeId = this.levelRegistry.getLevel(levelId)?.theme?.primary } = {}) {
        const levelKey = String(levelId);
        const existing = this.completedLevels.get(levelKey);

        const completion = {
            stars: Math.max(results.stars || 0, existing?.stars || 0),
            bestScore: Math.max(results.score || 0, existing?.bestScore || 0),
            bestTime: existing?.bestTime
                ? Math.min(results.time || Infinity, existing.bestTime)
                : results.time || 0,
            completedBonuses: this.mergeBonuses(
                results.bonuses || [],
                existing?.completedBonuses || [],
            ),
            completionDate: existing?.completionDate || new Date().toISOString(),
            attempts: (existing?.attempts || 0) + 1,
            themeId,
            themeIds: getOdysseyCompletionThemeIds({
                themeId, themeIds: getOdysseyCompletionThemeIds(existing),
            }),
        };

        this.completedLevels.set(levelKey, completion);

        // Update statistics
        this.statistics.totalAttempts = (this.statistics.totalAttempts || 0) + 1;
        this.updateStatistics(results);

        // Unlock next level
        const nextLevel = this.levelRegistry.getNextLevel(levelId);
        if (nextLevel) {
            this.unlockedLevels.add(nextLevel.id);
        }

        // A v4 migration can open several orbs at once. Beating the relocated
        // duel first must leave the earlier uncleared orb selected, as on reload.
        if (Number(levelId) === this.currentLevel) {
            let ahead = nextLevel;
            while (ahead && this.isLevelCompleted(ahead.id)) {
                const after = this.levelRegistry.getNextLevel(ahead.id);
                if (!after) break;
                ahead = after;
            }
            this.currentLevel = ahead?.id || levelId;
            this.currentChapter = ahead?.chapter
                || this.levelRegistry.getLevel(levelId)?.chapter
                || this.currentChapter;
        }

        console.log(`[OdysseyState] Level ${levelId} completed with ${completion.stars} stars`);
        // The clear leaves a charm (two for three stars), picked for the next uncleared orb.
        const roadAhead = this.levelRegistry.getLevel(this.currentLevel);
        const metBefore = odysseyCharmsMet(this.charms);
        const charmsFound = dropOdysseyCharms(this.charms, roadAhead, results.stars);
        // The charms met for the first time: the ceremony teaches each, and the next orb's HUD shows it.
        const charmsNew = odysseyCharmsNewlyMet(metBefore, charmsFound);
        this._noteCharmsToShow(charmsNew);
        const persisted = this.save();
        // Keep the historical completion shape in JSON and callers, while
        // exposing durability to reward presentation at the completion boundary.
        Object.defineProperty(completion, 'persisted', { value: persisted, enumerable: false });
        Object.defineProperty(completion, 'charmsFound', { value: charmsFound, enumerable: false });
        Object.defineProperty(completion, 'charmsNew', { value: charmsNew, enumerable: false });

        return completion;
    }

    /**
     * Merge bonus completion arrays (keep any true values)
     */
    mergeBonuses(newBonuses, existingBonuses) {
        const maxLength = Math.max(newBonuses.length, existingBonuses.length);
        const merged = [];

        for (let i = 0; i < maxLength; i++) {
            merged[i] = (newBonuses[i] || false) || (existingBonuses[i] || false);
        }

        return merged;
    }

    /**
     * Record a level attempt (without completion)
     * @param {number} levelId
     */
    recordAttempt(levelId) {
        this.currentLevelAttempts++;
        // Persist to the aggregate so FAILED attempts aren't lost (the per-level completion
        // record's `attempts` only counts completions — masterplan §2 #5).
        this.statistics.totalAttempts = (this.statistics.totalAttempts || 0) + 1;
        // The road remembers each fall in a row on one orb: the third leaves a charm that helps here.
        const { falls } = recordOdysseyCharmFall(this.charms, levelId);
        const pity = claimOdysseyPity(this.charms, this.levelRegistry?.getLevel?.(levelId), levelId);
        // A gift is always shown on the retry it was left for, met before or not.
        if (pity) this._noteCharmsToShow([pity], { gift: true });
        this.save();
        return { levelId, falls, pity };
    }

    // =============================
    // Charms
    // =============================

    /** Charms the next attempt's HUD points out: met for the first time, or just given by the road. */
    _noteCharmsToShow(ids, { gift = false } = {}) {
        if (!ids?.length) return;
        const noted = this._charmsToShow || { ids: [], gift: false };
        this._charmsToShow = { ids: [...new Set([...noted.ids, ...ids])], gift: noted.gift || gift };
    }

    /**
     * Take the charms to point out, and whether the road gave one of them (each is shown once;
     * nothing of this is saved).
     * @returns {{ ids: string[], gift: boolean }}
     */
    takeCharmsToShow() {
        const noted = this._charmsToShow || { ids: [], gift: false };
        this._charmsToShow = null;
        return { ids: noted.ids.filter((id) => odysseyCharmCount(this.charms, id) > 0), gift: noted.gift };
    }

    /** The bag: every charm held, in catalogue order, with its count. */
    getCharmBag() {
        return odysseyCharmBagEntries(this.charms);
    }

    /** How many of one charm are held. */
    getCharmCount(charmId) {
        return odysseyCharmCount(this.charms, charmId);
    }

    /** The bag by charm id, for the HUD tray. */
    getCharmCounts() {
        return { ...(this.charms?.bag || {}) };
    }

    getCharmBagTotal() {
        return odysseyCharmBagTotal(this.charms);
    }

    /** Charms found and used this journey. */
    getCharmStats() {
        return { found: this.charms?.found || 0, used: this.charms?.used || 0 };
    }

    /**
     * One charm out of the bag, on use. Saved at once: a used charm is gone whatever the
     * attempt comes to.
     * @returns {boolean} whether one was held
     */
    spendCharm(charmId) {
        if (!spendOdysseyCharm(this.charms, charmId)) return false;
        this.save({ emitEvent: false });
        return true;
    }

    // =============================
    // Statistics
    // =============================

    /**
     * Update aggregate statistics
     * @param {Object} sessionStats
     */
    updateStatistics(sessionStats) {
        // NOTE: totalPlayTime is accumulated ONLY by endSession() (whole-session wall-clock =
        // the documented "total time spent in Odyssey Mode"). Adding per-level results.time here
        // too double-counted it, since the session duration already contains those level times
        // (masterplan §2 #5).
        if (sessionStats.lines) {
            this.statistics.totalLinesCleared += sessionStats.lines;
        }
        if (sessionStats.score) {
            this.statistics.totalScore += sessionStats.score;
        }
        if (sessionStats.combo) {
            this.statistics.highestCombo = Math.max(
                this.statistics.highestCombo,
                sessionStats.combo,
            );
        }
        const cascadeDepth = sessionStats.maxCascadeDepth ?? sessionStats.cascadeDepth;
        if (cascadeDepth) {
            this.statistics.maxCascadeDepth = Math.max(
                this.statistics.maxCascadeDepth,
                cascadeDepth,
            );
        }

        // Recalculate total stars
        this.statistics.totalStars = this.getTotalStars();

        // Check chapters completed
        this.statistics.chaptersCompleted = this.getCompletedChapterCount();
    }

    /**
     * Get total stars earned across all levels
     * @returns {number}
     */
    getTotalStars() {
        let total = 0;
        for (const completion of this.completedLevels.values()) {
            total += completion.stars || 0;
        }
        return total;
    }

    /**
     * Get number of fully completed chapters
     * @returns {number}
     */
    getCompletedChapterCount() {
        let completedChapters = 0;

        for (const chapter of this.levelRegistry.getAllChapters()) {
            const chapterLevels = this.levelRegistry.getLevelsInChapter(chapter.id);
            if (chapterLevels.length > 0 && chapterLevels.every((level) => this.isLevelCompleted(level.id))) {
                completedChapters++;
            }
        }

        return completedChapters;
    }

    /**
     * Get stars earned in a specific chapter
     * @param {number} chapterId
     * @returns {number}
     */
    getStarsForChapter(chapterId) {
        let stars = 0;
        this.levelRegistry.getLevelsInChapter(chapterId).forEach((level) => {
            stars += this.getLevelStars(level.id);
        });

        return stars;
    }

    /**
     * Get maximum possible stars for a chapter
     * @param {number} chapterId
     * @returns {number}
     */
    getMaxStarsForChapter(chapterId) {
        return this.levelRegistry.getLevelsInChapter(chapterId).length * 3;
    }

    // =============================
    // Session Management
    // =============================

    /**
     * Start a session timer
     */
    startSession() {
        this.sessionStartTime = Date.now();
        this.currentLevelAttempts = 0;
    }

    /**
     * End the session and report whether the updated play time was persisted.
     */
    endSession() {
        if (this.sessionStartTime) {
            const sessionDuration = (Date.now() - this.sessionStartTime) / 1000;
            this.statistics.totalPlayTime += sessionDuration;
            this.sessionStartTime = null;
            return this.save();
        }
        return false;
    }

    /**
     * Get current session duration in seconds
     * @returns {number}
     */
    getSessionDuration() {
        if (!this.sessionStartTime) return 0;
        return (Date.now() - this.sessionStartTime) / 1000;
    }

    // =============================
    // Queries
    // =============================

    /**
     * Get overall progress percentage
     * @returns {number} 0-100
     */
    getOverallProgress() {
        const totalLevels = this.levelRegistry.getTotalLevels();
        const completed = this.completedLevels.size;
        return Math.round((completed / totalLevels) * 100);
    }

    /**
     * Get progress summary for UI
     * @returns {Object}
     */
    getProgressSummary() {
        const totalLevels = this.levelRegistry.getTotalLevels();
        const totalChapters = this.levelRegistry.getTotalChapters();
        return {
            currentChapter: this.currentChapter,
            currentLevel: this.currentLevel,
            completedLevels: this.completedLevels.size,
            totalLevels,
            totalStars: this.statistics.totalStars,
            maxStars: totalLevels * 3,
            chaptersCompleted: this.statistics.chaptersCompleted,
            totalChapters,
            overallProgress: this.getOverallProgress(),
        };
    }

    /**
     * Get chapter progress for UI
     * @param {number} chapterId
     * @returns {Object}
     */
    getChapterProgress(chapterId) {
        const chapterLevels = this.levelRegistry.getLevelsInChapter(chapterId);

        let completed = 0;
        let stars = 0;

        for (const level of chapterLevels) {
            if (this.isLevelCompleted(level.id)) {
                completed++;
            }
            stars += this.getLevelStars(level.id);
        }

        return {
            chapterId,
            completedLevels: completed,
            totalLevels: chapterLevels.length,
            stars,
            maxStars: chapterLevels.length * 3,
            isComplete: chapterLevels.length > 0 && completed === chapterLevels.length,
        };
    }
}

export default OdysseyStateManager;
