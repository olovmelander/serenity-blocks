/**
 * @fileoverview Records, one page per lot of the skyline: Single Player, Infinity,
 * Stillfall, Odyssey, Sukha and Versus (online). Each page leads with one line that says
 * what a column and a cell of its lot mean, then what its mode is about (its facts), then
 * its list. This file builds the markup from what records-data.js read; modals.js shows the
 * sheet and wires the lots (the tabs), skyline-view.js draws them.
 *
 * Records can arrive from another device through Steam Cloud, so every value is rendered
 * as a number, never as markup (audit SCORE-17).
 */
import { csIcon } from '../components/cosmic-icons.js';
import { statisticsForMode } from '../../core/progression/score-statistics.js';
import { formatPracticeTime } from '../effects/breathwork-practice-log.js';
import { SKYLINE_COLUMNS, SKYLINE_LOTS, formatRunLength } from './skyline-model.js';

export { formatRunLength };

/** The modes with records, in tab order: the skyline's lots. */
export const RECORD_MODES = SKYLINE_LOTS.map((lot) => lot.id);

const MODE_NAMES = Object.fromEntries(SKYLINE_LOTS.map((lot) => [lot.id, lot.name]));
const MODE_HUES = Object.fromEntries(SKYLINE_LOTS.map((lot) => [lot.id, lot.hue]));

/** The main menu cards an empty page's button plays. */
export const RECORD_MODE_CARDS = {
    single: 'single-player-card-btn',
    infinity: 'infinity-card-btn',
    stillfall: 'stillfall-card-btn',
    odyssey: 'odyssey-card-btn',
    sukha: 'sukha-card-btn',
    versus: 'online-multiplayer-card-btn',
};

const MEDALS = ['gold', 'silver', 'bronze'];

/** The best games a page lists. */
const LIST_ROWS = 10;

const recordNumber = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const escapeHtml = (value) => String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const formatNumber = (value) => recordNumber(value).toLocaleString();

/** "Today" for a record set today, so a fresh one is easy to find; the date otherwise. */
export function formatRecordDate(timestamp, now = new Date()) {
    if (!timestamp) return { text: '', today: false };
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return { text: '', today: false };
    if (date.toDateString() === now.toDateString()) return { text: 'Today', today: true };
    const text = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    return { text, today: false };
}

function plural(count, one, many = `${one}s`) {
    return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

/** What a saved game says under its score: Infinity by its run, Single Player by its climb. */
function scoreMeta(score, mode) {
    const lines = plural(recordNumber(score.lines), 'line');
    if (mode === 'infinity' && (recordNumber(score.cascade) > 0 || recordNumber(score.duration) > 0)) {
        return [
            recordNumber(score.cascade) > 0 ? `${formatNumber(score.cascade)}-chain cascade` : '',
            recordNumber(score.duration) > 0 ? formatRunLength(score.duration) : '',
            lines,
        ].filter(Boolean).join(' · ');
    }
    return `Level ${formatNumber(score.level)} · ${lines}`;
}

export function scoreRow(score, index, {
    mode = 'single', showReplay = false, canPlay = false, now,
} = {}) {
    const medal = MEDALS[index] || '';
    const points = formatNumber(score.score);
    const demoId = Number(score.demoId);
    let replay = '';
    if (showReplay) {
        replay = Number.isSafeInteger(demoId) && demoId > 0 && canPlay
            ? `<button type="button" class="play-demo-btn hs-play sb-btn" data-demo-id="${demoId}"
                    aria-label="Watch the replay of ${points}">
                    ${csIcon('play', 12, 'btn-icon-svg')}<span>Watch</span>
                </button>`
            : '<span class="hs-play hs-play--empty" aria-hidden="true"></span>';
    }
    const stamp = score.timestamp ? new Date(score.timestamp) : null;
    const iso = stamp && !Number.isNaN(stamp.getTime()) ? stamp.toISOString() : '';
    const date = formatRecordDate(score.timestamp, now);
    const dateClass = date.today ? 'hs-date hs-date--lit' : 'hs-date';
    return `
        <li class="hs-row${medal ? ` hs-row--${medal}` : ''}">
            <span class="hs-rank">${index + 1}</span>
            <div class="hs-main">
                <div class="hs-score">${points}</div>
                <div class="hs-meta">${scoreMeta(score, mode)}</div>
            </div>
            <time class="${dateClass}"${iso ? ` datetime="${iso}"` : ''}>${date.text}</time>
            ${replay}
        </li>`;
}

/**
 * A row that names a thing (a chapter, a tier, a session, a match) instead of a score.
 * `status` is plain words on the right; a `gold` row's tile is the lot's "best" gold.
 */
function namedRow({
    rank, name, meta, status = '', lit = false, gold = false,
}) {
    return `
        <li class="hs-row hs-row--named${gold ? ' hs-row--gold' : ''}">
            <span class="hs-rank">${formatNumber(rank)}</span>
            <div class="hs-main">
                <div class="hs-score hs-score--name">${escapeHtml(name)}</div>
                <div class="hs-meta">${escapeHtml(meta)}</div>
            </div>
            <span class="hs-date${lit ? ' hs-date--lit' : ''}">${escapeHtml(status)}</span>
        </li>`;
}

/**
 * The line over a page's facts: what a column and a cell of its lot mean. Each item is a
 * cell state of the skyline (`on`, `best`, `last`) and its words.
 */
function legendHtml(mode, items) {
    const key = (state) => `<i class="hs-legend__key is-${state}" aria-hidden="true"></i>`;
    const keys = items.map(([state, text]) => `
            <span class="hs-legend__item">${key(state)}${escapeHtml(text)}</span>`);
    return `<p class="hs-legend" data-hue="${MODE_HUES[mode]}">${keys.join('')}
        </p>`;
}

function factsHtml(facts) {
    return `<dl class="hs-stats-grid">${facts.map(([label, value]) => `
        <div class="hs-stat">
            <dt class="hs-stat-label">${label}</dt><dd class="hs-stat-value">${value}</dd>
        </div>`).join('')}
    </dl>`;
}

function listHtml(title, rows, modifier = '') {
    return `
            <h2 class="sb-sheet__section-title">${title}</h2>
            <ol class="hs-leaderboard${modifier ? ` hs-leaderboard--${modifier}` : ''}">${rows}</ol>`;
}

/** An empty lot's page: what will stand here, how, and a way to go and play it. */
function emptyHtml(mode, {
    title, note, action = 'Play', canPlay = false,
}) {
    const play = canPlay
        ? `<button type="button" class="sb-btn sb-btn--primary hs-empty__play"
            data-play-card="${RECORD_MODE_CARDS[mode]}">${action}</button>`
        : '';
    return {
        facts: '',
        list: `
        <div class="hs-empty">
            <p class="hs-empty__title">${title}</p>
            <p class="hs-empty__note">${note}</p>
            ${play}
        </div>`,
    };
}

/**
 * Single Player or Infinity: its own facts and best games.
 * @returns {{ facts: string, list: string }}
 */
export function scoresTabHtml(mode, {
    scores, stats, canWatch = false, canStart = false, newPlayer = false, now,
}) {
    const own = statisticsForMode(stats, mode);
    if (!scores.length) {
        if (mode === 'infinity') {
            return emptyHtml(mode, {
                title: 'No Infinity runs yet.',
                note: 'Every run you finish adds a column to the skyline, as tall as the time it lasted.',
                canPlay: canStart,
            });
        }
        return emptyHtml(mode, {
            // A new player's first lot: nothing stands anywhere yet.
            title: newPlayer ? 'Your first game lays the first column.' : 'No Single Player games yet.',
            note: 'Every game you finish adds a column to the skyline, as tall as the level it reached.',
            canPlay: canStart,
        });
    }
    const games = own.totalGames;
    const facts = mode === 'infinity'
        ? [
            ['Best cascade', own.bestCascade ? `${formatNumber(own.bestCascade)}-chain` : '—'],
            ['Longest run', own.longestRun ? formatRunLength(own.longestRun) : '—'],
            ['Best score', formatNumber(own.highestScore)],
            ['Runs', formatNumber(games)],
        ]
        : [
            ['Best score', formatNumber(own.highestScore)],
            ['Highest level', formatNumber(own.highestLevel)],
            ['Games', formatNumber(games)],
            ['Average', games > 0 ? formatNumber(Math.round(own.totalScore / games)) : '0'],
        ];
    const legend = legendHtml(mode, [
        ['on', mode === 'infinity'
            ? 'One column is one run, as tall as the time it lasted'
            : 'One column is one game, as tall as the level it reached'],
        // Infinity's lot is named for its longest run, so gold marks that one there.
        ['best', mode === 'infinity' && scores.some((score) => recordNumber(score.duration) > 0)
            ? 'Your longest run'
            : 'Your best score'],
        ['last', 'Your latest'],
    ]);
    const showReplay = scores.some((score) => score.demoId);
    const rows = scores
        .map((score, index) => scoreRow(score, index, {
            mode, showReplay, canPlay: canWatch, now,
        }))
        .join('');
    return {
        facts: `${legend}${factsHtml(facts)}`,
        list: listHtml(mode === 'infinity' ? 'Best runs' : 'Top scores', rows, showReplay ? 'demos' : ''),
    };
}

/**
 * Odyssey: stars, orbs and chapters, and each chapter's progress.
 * @returns {{ facts: string, list: string }}
 */
export function odysseyTabHtml(odyssey, { canStart = false } = {}) {
    if (!odyssey?.summary?.completedOrbs) {
        return emptyHtml('odyssey', {
            title: 'No Odyssey orbs cleared yet.',
            note: 'Each chapter is a column, and every orb you clear lights a cell in it.',
            action: 'Begin the journey',
            canPlay: canStart,
        });
    }
    const { summary, chapters } = odyssey;
    const facts = factsHtml([
        ['Stars', `${formatNumber(summary.stars)} / ${formatNumber(summary.maxStars)}`],
        ['Orbs', `${formatNumber(summary.completedOrbs)} / ${formatNumber(summary.totalOrbs)}`],
        ['Chapters', `${formatNumber(summary.completedChapters)} / ${formatNumber(summary.totalChapters)}`],
        ['Three stars', formatNumber(odyssey.threeStars)],
    ]);
    const upNext = chapters.find((chapter) => chapter.levels.includes(odyssey.next));
    const nextIsOpen = Boolean(upNext) && !odyssey.completedIds?.has(odyssey.next);
    const legend = legendHtml('odyssey', [
        ['on', 'One column is one chapter; each cell is an orb you cleared'],
        ...(recordNumber(odyssey.threeStars) > 0 ? [['best', 'Three stars']] : []),
        ...(nextIsOpen ? [['last', 'The next orb']] : []),
    ]);
    const rows = chapters.map((chapter) => {
        const complete = chapter.cleared === chapter.levels.length;
        const levels = `${formatNumber(chapter.cleared)} of ${plural(chapter.levels.length, 'orb')}`;
        const stars = `${formatNumber(chapter.stars)} of ${formatNumber(chapter.levels.length * 3)} stars`;
        let status = '';
        if (complete) status = 'Complete';
        else if (chapter === upNext) status = 'Up next';
        return namedRow({
            rank: chapter.id, name: chapter.name, meta: `${levels} · ${stars}`, status, gold: complete,
        });
    }).join('');
    return { facts: `${legend}${facts}`, list: listHtml('Chapters', rows, 'chapters') };
}

/**
 * Stillfall: what is solved, and the bank's twelve tiers with their progress.
 * @param {ReturnType<typeof import('./records-data.js').stillfallRecords> | null} stillfall
 * @param {{ canStart?: boolean, perCell?: number }} [options] `perCell`: puzzles a cell of the lot stands for
 * @returns {{ facts: string, list: string }}
 */
export function stillfallTabHtml(stillfall, { canStart = false, perCell = 1 } = {}) {
    if (!stillfall?.done) {
        return emptyHtml('stillfall', {
            title: 'No Stillfall puzzles solved yet.',
            note: 'Every puzzle you solve lights a cell of the skyline, row by row from the floor.',
            canPlay: canStart,
        });
    }
    const { tiers } = stillfall;
    const complete = tiers.filter((tier) => tier.done === tier.total).length;
    const facts = factsHtml([
        ['Solved', `${formatNumber(stillfall.done)} / ${formatNumber(stillfall.total)}`],
        ['Remaining', formatNumber(stillfall.total - stillfall.done)],
        ['Tiers open', `${formatNumber(tiers.filter((tier) => tier.open).length)} / ${formatNumber(tiers.length)}`],
        ['Tiers complete', `${formatNumber(complete)} / ${formatNumber(tiers.length)}`],
    ]);
    const legend = legendHtml('stillfall', perCell > 1
        ? [['on', `One cell is ${formatNumber(perCell)} puzzles, lit when all are solved`], ['last', 'Some solved']]
        : [['on', 'One cell is one puzzle, lit when you solve it']]);
    const rows = tiers.map((tier) => {
        const done = tier.done === tier.total;
        let status = 'Locked';
        if (done) status = 'Complete';
        else if (tier.open) status = 'Open';
        return namedRow({
            rank: tier.tier,
            name: tier.name,
            meta: `${formatNumber(tier.done)} of ${plural(tier.total, 'puzzle')} solved`,
            status,
            gold: done,
        });
    }).join('');
    return { facts: `${legend}${facts}`, list: listHtml('Tiers', rows, 'tiers') };
}

/**
 * Sukha: the practice as the log keeps it, and each session with its count and last sitting.
 * @param {ReturnType<typeof import('./records-data.js').sukhaRecords> | null} sukha
 * @returns {{ facts: string, list: string }}
 */
export function sukhaTabHtml(sukha, { canStart = false, now } = {}) {
    if (!sukha?.practised) {
        return emptyHtml('sukha', {
            title: 'No Sukha sessions practised yet.',
            note: 'Each session is a column of the skyline, a cell taller every time you practise it.',
            action: 'Choose a session',
            canPlay: canStart,
        });
    }
    const facts = factsHtml([
        ['Sessions practised', `${formatNumber(sukha.practised)} / ${formatNumber(sukha.sessions.length)}`],
        ['Days practised', formatNumber(sukha.days)],
        ['Sessions completed', formatNumber(sukha.completed)],
        ['Time practised', escapeHtml(formatPracticeTime(sukha.seconds))],
    ]);
    const legend = legendHtml('sukha', [
        ['on', 'One column is one session, a cell for each time you practised it'],
    ]);
    const rows = sukha.sessions.map((session, index) => {
        const last = formatRecordDate(session.lastAt, now);
        let meta = 'Not practised yet';
        if (session.times > 0) {
            meta = `Practised ${session.times === 1 ? 'once' : `${formatNumber(session.times)} times`}`;
            if (session.completed < session.times) meta += ` · ${formatNumber(session.completed)} completed`;
        }
        return namedRow({
            rank: index + 1, name: session.name, meta, status: session.times > 0 ? last.text : '', lit: last.today,
        });
    }).join('');
    return { facts: `${legend}${facts}`, list: listHtml('Sessions', rows, 'sessions') };
}

/**
 * Versus: the online matches the record book holds, the latest first. A match keeps its
 * result, knockouts, lines and minutes, but no date.
 * @param {ReturnType<typeof import('./records-data.js').versusRecords> | null} versus
 * @returns {{ facts: string, list: string }}
 */
export function versusTabHtml(versus, { canStart = false } = {}) {
    const matches = versus?.matches || [];
    if (!matches.length) {
        return emptyHtml('versus', {
            title: 'Online matches you finish land here.',
            note: 'Each match is a column of the skyline: a win stands a cell taller for every knockout.',
            action: 'Find a match',
            canPlay: canStart,
        });
    }
    const most = Math.max(...matches.map((match) => match.kills));
    const facts = factsHtml([
        ['Matches', formatNumber(matches.length)],
        ['Wins', formatNumber(versus.wins)],
        ['Knockouts', formatNumber(versus.kills)],
        ['Most in a match', formatNumber(most)],
    ]);
    const legend = legendHtml('versus', [
        ['on', 'One column is one match; a win stands a cell taller for every knockout'],
        ['best', 'Most knockouts'],
        ['last', 'A loss'],
    ]);
    // The matches the lot shows as columns, the latest first; its gold column (the win with the
    // most knockouts, the newer of two) is the gold row.
    const latest = matches.slice(-SKYLINE_COLUMNS).reverse();
    const best = latest.reduce((top, match) => (match.win && (!top || match.kills > top.kills) ? match : top), null);
    const rows = latest.map((match, index) => namedRow({
        rank: index + 1,
        name: match.win ? 'Win' : 'Loss',
        meta: [
            plural(match.kills, 'knockout'),
            plural(match.lines, 'line'),
            match.minutes > 0 ? `${formatNumber(match.minutes)} min` : '',
        ].filter(Boolean).join(' · '),
        gold: match === best,
    })).join('');
    return { facts: `${legend}${facts}`, list: listHtml('Latest matches', rows, 'matches') };
}

/**
 * A lot's page from what the sheet read (records-data.js `loadRecordsData`).
 * @param {string} mode a RECORD_MODES id
 * @param {Awaited<ReturnType<typeof import('./records-data.js').loadRecordsData>>} data
 * @param {{ canWatch?: boolean, canStart?: boolean, newPlayer?: boolean, perCell?: number, now?: Date }} [options]
 * @returns {{ facts: string, list: string }}
 */
export function recordsPageHtml(mode, data, {
    canWatch = false, canStart = false, newPlayer = false, perCell = 1, now,
} = {}) {
    if (mode === 'odyssey') return odysseyTabHtml(data.odyssey, { canStart });
    if (mode === 'stillfall') return stillfallTabHtml(data.stillfall, { canStart, perCell });
    if (mode === 'sukha') return sukhaTabHtml(data.sukha, { canStart, now });
    if (mode === 'versus') return versusTabHtml(data.versus, { canStart });
    const scores = mode === 'infinity' ? data.scores.infinity : data.scores.single;
    return scoresTabHtml(mode === 'infinity' ? 'infinity' : 'single', {
        scores: scores.slice(0, LIST_ROWS), stats: data.stats, canWatch, canStart, newPlayer, now,
    });
}

/** Lifetime totals across the modes that save a score, as one quiet line. */
export function allModesLine(stats) {
    const games = recordNumber(stats?.totalGames);
    if (games <= 0) return '';
    return `All modes · ${plural(games, 'game')} · ${formatNumber(stats.totalLines)} lines cleared`;
}

export function recordModeName(mode) {
    return MODE_NAMES[mode] || MODE_NAMES.single;
}
