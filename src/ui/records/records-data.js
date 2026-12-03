/**
 * @fileoverview What the Records sheet reads: each mode's saved data, from the stores the
 * game already keeps. Nothing here writes, and nothing new is saved for Records.
 *
 *   Single Player, Infinity   the saved games (high-scores.js, up to SCORES_PER_MODE a mode)
 *   Odyssey                   the saved journey against the level registry
 *   Stillfall                 the solved puzzles against the puzzle bank and its tiers
 *   Sukha                     the practice log against the session catalogue
 *   Versus                    the online matches in the record book (mode 'ffa')
 *
 * Local Versus saves nothing, so it has no lot. skyline-model.js turns this into the six
 * lots; records-view.js draws each lot's page.
 */
import { SCORES_PER_MODE, statisticsForMode } from '../../core/progression/score-statistics.js';
import { validRun } from '../../core/progression/record-book.js';
import { buildSkyline } from './skyline-model.js';

const recordNumber = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);

/**
 * The Odyssey from the save: what is cleared and starred, chapter by chapter, against the
 * journey's levels (stale or debug save entries left out, as the campaign summary does).
 */
export async function loadOdysseyRecords() {
    const [
        { getLevelRegistry },
        { readSavedOdysseyProgress },
        { getValidCompletedLevels },
        { getOdysseyCampaignSummary },
    ] = await Promise.all([
        import('../../core/odyssey/LevelRegistry.js'),
        import('../effects/breathing/breath-collection.js'),
        import('../../core/progression/theme-collection-model.js'),
        import('../../core/odyssey/odyssey-campaign-summary.js'),
    ]);
    const registry = getLevelRegistry();
    const progress = readSavedOdysseyProgress();
    const completed = getValidCompletedLevels(progress, registry.getAllLevels());
    const starsOf = (id) => Math.max(0, Math.min(3, recordNumber(completed.get(id)?.stars)));
    const summary = getOdysseyCampaignSummary(registry, {
        isLevelCompleted: (id) => completed.has(id),
        getLevelStars: starsOf,
    });
    const chapters = registry.getAllChapters().map((chapter) => {
        const levels = registry.getLevelsInChapter(chapter.id).map((level) => level.id);
        return {
            id: chapter.id,
            name: String(chapter.name || '').split(' & ')[0],
            levels,
            cleared: levels.filter((id) => completed.has(id)).length,
            stars: levels.reduce((sum, id) => sum + starsOf(id), 0),
        };
    });
    return {
        summary,
        chapters,
        completedIds: new Set(completed.keys()),
        starsById: new Map([...completed.keys()].map((id) => [id, starsOf(id)])),
        threeStars: [...completed.keys()].filter((id) => starsOf(id) === 3).length,
        next: recordNumber(progress?.currentLevel) || 1,
    };
}

/**
 * Stillfall: the bank in order, its tiers with their progress, and what is solved.
 * @param {{ puzzles: readonly { id: string, tier: number }[], tiers: readonly { tier: number, name: string }[],
 *   solved: unknown, open?: Iterable<string> }} bank
 */
export function stillfallRecords({
    puzzles, tiers, solved, open = [],
}) {
    const ids = puzzles.map((puzzle) => puzzle.id);
    const known = new Set(ids);
    // A solve the bank no longer has (a puzzle renamed or retired) is not counted.
    const solvedIds = [...new Set((Array.isArray(solved) ? solved : []).filter((id) => known.has(id)))];
    const done = new Set(solvedIds);
    const openIds = new Set(open);
    return {
        puzzles: ids,
        solved: solvedIds,
        total: ids.length,
        done: solvedIds.length,
        tiers: tiers.map(({ tier, name }) => {
            const own = puzzles.filter((puzzle) => puzzle.tier === tier);
            return {
                tier,
                name,
                total: own.length,
                done: own.filter((puzzle) => done.has(puzzle.id)).length,
                open: own.some((puzzle) => openIds.has(puzzle.id)),
            };
        }).filter((tier) => tier.total > 0),
    };
}

export async function loadStillfallRecords() {
    const [{ STILLFALL_PUZZLES, TIERS, openPuzzleIds }, { readSolvedStillfall }] = await Promise.all([
        import('../../core/stillfall/puzzle-bank.js'),
        import('../stillfall/stillfall-hud.js'),
    ]);
    const solved = readSolvedStillfall();
    return stillfallRecords({
        puzzles: STILLFALL_PUZZLES, tiers: TIERS, solved, open: openPuzzleIds(solved),
    });
}

const dayOf = (time) => {
    const date = new Date(time);
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
};

/**
 * Sukha: each session of the catalogue with the times it was practised (every sitting the
 * log kept, finished or not), the times it was completed and when it was last practised.
 * @param {{ count?: number, seconds?: number, last?: { id?: string, at?: number } | null,
 *   entries?: { id?: string, at?: number, completed?: boolean }[] } | null} log readPracticeLog()
 * @param {{ id: string, name: string }[]} catalogue in the catalogue's order
 */
export function sukhaRecords(log, catalogue) {
    const entries = Array.isArray(log?.entries) ? log.entries : [];
    const sessions = catalogue.map(({ id, name }) => {
        const own = entries.filter((entry) => entry?.id === id);
        let times = own.length;
        let lastAt = own.reduce((latest, entry) => Math.max(latest, recordNumber(entry.at)), 0);
        // A log from before sittings were kept one by one still names the last session sat.
        if (!times && log?.last?.id === id) {
            times = 1;
            lastAt = recordNumber(log.last.at);
        }
        return {
            id, name, times, completed: own.filter((entry) => entry.completed !== false).length, lastAt,
        };
    });
    const days = new Set(entries.map((entry) => dayOf(recordNumber(entry?.at))));
    if (!days.size && sessions.some((session) => session.times > 0)) days.add('last');
    return {
        sessions,
        practised: sessions.filter((session) => session.times > 0).length,
        days: days.size,
        completed: Math.round(recordNumber(log?.count)),
        seconds: Math.round(recordNumber(log?.seconds)),
    };
}

export async function loadSukhaRecords() {
    const [{ STARTER_SESSIONS, BREATH_LADDER }, { sukhaSessionName }, { readPracticeLog }] = await Promise.all([
        import('../effects/breathing/breath-collection.js'),
        import('../effects/breathing/breath-openings.js'),
        import('../effects/breathwork-practice-log.js'),
    ]);
    const ids = [...STARTER_SESSIONS, ...BREATH_LADDER.map((step) => step.session)];
    return sukhaRecords(readPracticeLog(), ids.map((id) => ({ id, name: sukhaSessionName(id) })));
}

/**
 * Versus: the online matches in the record book, oldest first (the order they were saved
 * in; a match keeps no date). Each is a win or a loss, its knockouts, lines and minutes.
 * @param {{ recordBook?: { runs?: Record<string, any> } } | null | undefined} stats getStatistics()
 */
export function versusRecords(stats) {
    const matches = Object.entries(stats?.recordBook?.runs || {})
        .filter(([id, run]) => run?.mode === 'ffa' && validRun(id, run))
        .map(([, run]) => ({
            win: run.win === true,
            kills: recordNumber(run.kills),
            lines: recordNumber(run.lines),
            minutes: Math.round(recordNumber(run.duration) / 60),
        }));
    return {
        matches,
        wins: matches.filter((match) => match.win).length,
        kills: matches.reduce((sum, match) => sum + match.kills, 0),
    };
}

/** A lot whose store cannot be read stands empty; the rest of the sheet still opens. */
async function quietly(load, name) {
    try {
        return await load();
    } catch (error) {
        console.warn(`[Records] ${name} could not be read:`, error?.message || error);
        return null;
    }
}

/**
 * Everything the sheet shows, read once each time it opens.
 * @param {{ getStatistics: Function, getTopScores: Function }} highScoreManager
 */
export async function loadRecordsData(highScoreManager) {
    const stats = await highScoreManager.getStatistics();
    const [single, infinity, odyssey, stillfall, sukha] = await Promise.all([
        highScoreManager.getTopScores(SCORES_PER_MODE, { mode: 'single' }),
        highScoreManager.getTopScores(SCORES_PER_MODE, { mode: 'infinity' }),
        quietly(loadOdysseyRecords, 'Odyssey'),
        quietly(loadStillfallRecords, 'Stillfall'),
        quietly(loadSukhaRecords, 'Sukha'),
    ]);
    return {
        stats,
        scores: { single: single || [], infinity: infinity || [] },
        odyssey,
        stillfall,
        sukha,
        versus: versusRecords(stats),
    };
}

/** The skyline for what loadRecordsData() read. */
export function skylineOf(data) {
    return buildSkyline({
        single: {
            games: data.scores.single,
            bestScore: data.scores.single.length ? statisticsForMode(data.stats, 'single').highestScore : 0,
        },
        infinity: {
            games: data.scores.infinity,
            longestRun: data.scores.infinity.length ? statisticsForMode(data.stats, 'infinity').longestRun : 0,
        },
        stillfall: { puzzles: data.stillfall?.puzzles, solved: data.stillfall?.solved },
        odyssey: {
            chapters: data.odyssey?.chapters,
            completed: data.odyssey?.completedIds,
            stars: data.odyssey?.starsById,
            next: data.odyssey?.next,
        },
        sukha: {
            sessions: data.sukha?.sessions.map((session) => session.id),
            counts: Object.fromEntries((data.sukha?.sessions || []).map((session) => [session.id, session.times])),
        },
        versus: { matches: data.versus?.matches },
    });
}
