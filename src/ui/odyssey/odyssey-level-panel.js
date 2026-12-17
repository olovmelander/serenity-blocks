/**
 * The map's orb card, docked at the foot of the live map (docs/ODYSSEY_ORB_CARD_REVIEW_2026-12-17.md).
 * The world shows the place; the card says what to do next. Its first view is short: the orb's
 * name, number, state and stars over a crop of its own artwork (in its chapter's light, marked
 * for a boss, a rival or a showcase), one answer chosen by where the player stands
 * (odyssey-orb-card-model.js) and the action. Details adds the three star goals, the orb's rules
 * as they are now, and the optional reading: the tip, the charms held that help here, the
 * records. The authored scenery stays in the Chapter Atlas and, here, as text for a screen reader.
 * Pure DOM by id; the mode owns selection, prefetch, the Play button and the charm bag.
 * Shell: BoardInfoOverlay.js; how it is shown: odyssey-orb-card-view.js; look:
 * public/styles/odyssey-map.css.
 */
import {
    SteamLeaderboardPanel, friendComparison, formatMilliseconds, modeBoards, steamLeaderboardsAvailable,
} from '../components/steam-leaderboard-panel.js';
import steamService from '../../core/steam/steam-service.js';
import { localOrbBest } from '../../core/progression/record-book.js';
import { odysseyCharmHelps } from '../../core/odyssey/odyssey-charm-bag.js';
import { describeOdysseyPanelCharms } from './odyssey-charm-copy.js';
import { createOdysseyCharmIconNode } from './odyssey-charm-icon-stage.js';
import { createOdysseyStarRow, odysseyLevelThemeId, odysseyOrbArtUrl } from './odyssey-orb-art.js';
import { odysseyChapterHorizon } from './odyssey-chapter-horizon.js';
import { describeOdysseyOrbCard } from './odyssey-orb-card-model.js';
import { prepareOdysseyOrbCardView } from './odyssey-orb-card-view.js';

export { reopenOdysseyOrbCard } from './odyssey-orb-card-view.js';

/** The kind of orb, as the map marks it: a rival duel, the chapter's boss, a showcase, or none. */
export function describeOdysseyOrbKind(level) {
    if (!level) return null;
    if (level.mechanics?.versus) {
        return { id: 'rival', label: `Rival duel · ${level.mechanics.versus.botName || 'Rival'}` };
    }
    // One per chapter (campaign-order resolveChapterBossIds), as the map's crown marks it.
    if (level.chapterBoss) {
        const showcase = level.victoryLapPolicy === 'showcase';
        return { id: 'boss', label: showcase ? 'Chapter boss · Showcase' : 'Chapter boss' };
    }
    if (level.victoryLapPolicy === 'showcase') return { id: 'showcase', label: 'Showcase' };
    return null;
}

/**
 * The orb's state as the navigator names it: cleared once completed, locked while shut, and
 * otherwise the orb the journey waits on (orbs open one after another).
 */
export function describeOdysseyPanelOrbState({ completion = null, unlocked = false } = {}) {
    if (completion) return 'cleared';
    return unlocked ? 'next' : 'locked';
}

/** Play's word for an orb: Locked while shut, Play again once cleared, else Play. */
export function describeOdysseyPanelPlayLabel({ completion = null, unlocked = true } = {}) {
    if (!unlocked) return 'Locked';
    return completion ? 'Play again' : 'Play';
}

/**
 * Play after a launch that did not start: no longer pressed, and its own word again for the
 * selected orb (with nothing selected the word stays).
 * @param {Document} doc
 * @param {number|null} levelId the selected orb
 * @param {{ getLevelCompletion?: (id: number) => object|null }} [state] the journey's state
 */
export function resetOdysseyPanelPlay(doc, levelId, state) {
    const playBtn = doc?.getElementById?.('level-panel-play-btn');
    if (!playBtn) return;
    playBtn.classList?.remove('clicked');
    if (!levelId) return;
    playBtn.textContent = describeOdysseyPanelPlayLabel({ completion: state?.getLevelCompletion?.(levelId) });
}

function setText(doc, id, text) {
    const node = doc.getElementById(id);
    if (node) node.textContent = text;
    return node;
}

function setData(node, name, value) {
    if (node?.dataset) node.dataset[name] = value;
}

function clearChildren(node) {
    if (typeof node.replaceChildren === 'function') node.replaceChildren();
    else node.innerHTML = '';
}

function fillList(doc, id, items) {
    const list = doc.getElementById(id);
    if (!list) return;
    clearChildren(list);
    items.forEach((text) => {
        const item = doc.createElement('li');
        item.textContent = text;
        list.appendChild(item);
    });
    list.hidden = items.length === 0;
}

/**
 * The star goals, each led by its tier's stars (one, two, three), lit in gold once earned, with
 * the bonuses a star counts spelled out under it. Where no star row can be drawn (no document),
 * the tier says it in words ("2 stars"), never a ★.
 */
function fillStarGoals(doc, goals) {
    const list = doc.getElementById('level-panel-star-goals');
    if (!list) return;
    clearChildren(list);
    goals.forEach(({
        tier, text, note, earned,
    }) => {
        const item = doc.createElement('li');
        if (earned) item.className = 'is-earned';
        setData(item, 'tier', String(tier));
        const label = `${tier} ${tier === 1 ? 'star' : 'stars'}`;
        const stars = createOdysseyStarRow(earned ? tier : 0, {
            total: tier, className: 'level-star-goal__tier', label,
        });
        if (stars) {
            item.appendChild(stars);
        } else {
            const fallback = doc.createElement('span');
            fallback.className = 'level-star-goal__tier';
            fallback.textContent = label;
            item.appendChild(fallback);
        }
        const words = doc.createElement('span');
        words.className = 'level-star-goal__text';
        words.textContent = text;
        item.appendChild(words);
        if (note) {
            const more = doc.createElement('small');
            more.className = 'level-star-goal__note';
            more.textContent = note;
            item.appendChild(more);
        }
        list.appendChild(item);
    });
    list.hidden = goals.length === 0;
}

/**
 * The orb's own artwork as the head's picture, and its chapter's horizon beside the stars. The
 * 3D orb is the portrait; the card only crops the same world. Set again only when the orb
 * changes, so a re-render does not reload it; a missing image leaves the chapter glass, and the
 * next selection never inherits the last sky.
 */
function renderScene(doc, level) {
    const scene = doc.getElementById('level-panel-scene');
    if (!scene) return;
    const themeId = odysseyLevelThemeId(level);
    const key = [level.id, themeId, level.chapter].join('|');
    if (scene.dataset?.artKey === key) return;
    const src = odysseyOrbArtUrl(themeId);
    scene.style.setProperty('--card-art', src ? `url("${src}")` : 'none');
    const drawing = doc.getElementById('level-panel-horizon');
    if (drawing) drawing.innerHTML = odysseyChapterHorizon(level.chapter);
    setData(scene, 'artKey', key);
}

/** Light the selected orb's chapter on the header's journey meter (BoardInfoOverlay.js). */
function markMeterChapter(doc, chapterId) {
    const meter = doc.getElementById('odyssey-map-meter');
    if (!meter?.children) return;
    Array.from(meter.children).forEach((group) => {
        group.classList?.toggle('is-selected', group.dataset?.odyChapter === String(chapterId));
    });
}

/** Play the panel's entrance again: the layout read between the two class changes restarts it. */
function restartEntrance(panel) {
    if (!panel?.classList || typeof panel.offsetWidth !== 'number') return;
    panel.classList.remove('is-entering');
    if (panel.offsetWidth >= 0) panel.classList.add('is-entering');
}

/**
 * The charm line: the charms held that do something on this orb, and why one held does not
 * (odyssey-charm-copy.js); nothing for an empty bag. Read-only; the charms are used during the
 * orb, never chosen here.
 * @param {Document} doc
 * @param {object} level the authored orb
 * @param {readonly { id: string, name: string, count: number }[] | null} charms the bag
 */
export function renderOdysseyPanelCharms(doc, level, charms) {
    const hint = doc.getElementById('level-panel-charm-hint');
    if (!hint) return;
    const line = describeOdysseyPanelCharms(charms, level);
    hint.textContent = line || '';
    hint.hidden = !line;
    if (!line || typeof hint.prepend !== 'function') return;
    // The helping charms' live icons ahead of the words.
    const icons = (charms || [])
        .filter((entry) => entry.count > 0 && odysseyCharmHelps(level, entry.id))
        .map((entry) => createOdysseyCharmIconNode(entry.id))
        .filter(Boolean);
    if (icons.length) hint.prepend(...icons);
}

/**
 * The orb's records in Details: its unassisted best with what the clock counts, and the Steam
 * comparison where Steam is there. A cleared orb with every star shows the same best in its
 * first view (`bestNode`), and nothing while there is none.
 */
let orbRecords = null;
function renderRecords(doc, level, bestNode) {
    const host = doc.getElementById('level-panel-records');
    orbRecords?.destroy();
    orbRecords = null;
    if (bestNode) {
        bestNode.textContent = '';
        bestNode.hidden = true;
    }
    if (!host?.replaceChildren) return;
    host.replaceChildren();
    const board = modeBoards('odyssey').find((entry) => entry.orb === Number(level.id));
    if (!board) return;
    const note = doc.createElement('p');
    const clock = level.victoryLapPolicy === 'none' || level.mechanics?.versus
        ? 'The clock stops when you finish.' : 'The clock runs until you bank the clear, including a victory lap.';
    const showBest = (best) => {
        note.textContent = (best ? `Unassisted best · ${formatMilliseconds(best)}. ` : '') + clock;
        if (!bestNode || !best) return;
        bestNode.textContent = `Unassisted best · ${formatMilliseconds(best)}`;
        bestNode.hidden = false;
    };
    const { records } = steamService;
    showBest(records?.bests?.[board.name]?.score);
    note.className = 'level-record-note';
    host.appendChild(note);
    records?.manager?.getStatistics().then((snapshot) => {
        if (host.contains(note)) showBest(localOrbBest(snapshot.recordBook, level.id));
    }).catch(() => {});
    if (!steamLeaderboardsAvailable()) return;
    const compare = doc.createElement('details');
    const toggle = doc.createElement('summary');
    toggle.textContent = 'Compare on Steam';
    const panelHost = doc.createElement('div');
    compare.append(toggle, panelHost);
    host.appendChild(compare);
    compare.addEventListener('toggle', () => {
        if (!compare.open || !host.contains(compare) || orbRecords?.container === panelHost) return;
        orbRecords?.destroy();
        orbRecords = new SteamLeaderboardPanel({ title: 'Orb records', boards: [board] });
        orbRecords.mount(panelHost);
    });
    friendComparison(board).then((result) => {
        if (!result || !host.contains(compare)) return;
        const parts = [];
        if (result.self?.rank) parts.push(`My rank #${result.self.rank}`);
        if (result.friend) parts.push(`${result.friend.name} · ${formatMilliseconds(result.friend.score)}`);
        if (result.friend && result.self) {
            const delta = result.self.score - result.friend.score;
            parts.push(delta === 0 ? 'Tied' : formatMilliseconds(Math.abs(delta)) + (delta < 0 ? ' ahead' : ' behind'));
        }
        if (parts.length) toggle.textContent = `${parts.join(' · ')} · Compare`;
    });
}

/**
 * @param {object} options
 * @param {object} options.level the resolved presentation of the selected orb
 * @param {object|null} [options.previousLevel] the orb before it on the route, which opens it
 * @param {object|null} [options.completion] the saved completion, if any
 * @param {boolean} options.unlocked whether the orb can be played now
 * @param {string} [options.chapterName]
 * @param {readonly { id: string, name: string, count: number }[] | null} [options.charms] the bag, for one
 *   read-only line naming the charms held that help here
 * @param {object|null} [options.currentLevel] the orb the journey waits on: where a locked orb's
 *   action leads
 * @param {Document} [doc]
 */
export function renderOdysseyLevelPanel({
    level, previousLevel = null, completion = null, unlocked = false, chapterName = '', charms = null,
    currentLevel = null,
}, doc = globalThis.document) {
    if (!level || !doc) return;
    const card = describeOdysseyOrbCard({
        level, previousLevel, completion, unlocked, currentLevel,
    });
    const {
        state, stars, summary, action,
    } = card;
    const kind = describeOdysseyOrbKind(level);

    // The chapter's light tints the card; the state and kind dress its eyebrow. A fresh
    // selection opens compact (odyssey-orb-card-view.js).
    const panel = doc.getElementById('odyssey-level-panel');
    if (panel) {
        prepareOdysseyOrbCardView(panel, level.id, doc);
        setData(panel, 'odyChapter', String(level.chapter ?? ''));
        setData(panel, 'state', state);
        setData(panel, 'kind', kind?.id || '');
    }
    renderScene(doc, level);
    markMeterChapter(doc, level.chapter);

    const kindNode = doc.getElementById('level-panel-kind');
    if (kindNode) {
        kindNode.textContent = kind?.label || '';
        kindNode.hidden = !kind;
        setData(kindNode, 'kind', kind?.id || '');
    }
    setText(doc, 'level-panel-number', `Orb ${level.id}`);
    setText(doc, 'level-panel-state', card.stateLabel);
    setText(doc, 'level-panel-name', level.pathLabel || level.name);
    // Heard, not shown: the header names the chapter, and the Atlas shows the scenery.
    setText(doc, 'level-panel-chapter', `Chapter ${level.chapter}${chapterName ? `: ${chapterName}` : ''}`);
    setText(doc, 'level-panel-description', level.description || level.metadata?.description || '');

    const starsNode = doc.getElementById('level-panel-stars');
    if (starsNode) {
        const row = createOdysseyStarRow(stars, { className: 'level-panel__star-row' });
        if (row && typeof starsNode.replaceChildren === 'function') starsNode.replaceChildren(row);
        else starsNode.textContent = `${stars} of 3 stars`;
        setData(starsNode, 'earned', stars > 0 ? 'true' : 'false');
        starsNode.ariaLabel = `${stars} of 3 stars earned`;
        starsNode.setAttribute?.('aria-label', `${stars} of 3 stars earned`);
    }

    // The first view: one answer, chosen by where the player stands on this orb.
    setText(doc, 'level-panel-kicker', summary.kicker);
    setText(doc, 'level-panel-goal', summary.headline);
    fillList(doc, 'level-panel-notes', summary.lines);

    // Details: the star goals, the orb's rules as they are now, then the optional reading.
    fillStarGoals(doc, card.tiers);
    const starGoalsLabel = doc.getElementById('level-panel-star-goals-label');
    if (starGoalsLabel) starGoalsLabel.hidden = card.tiers.length === 0;
    fillList(doc, 'level-panel-rules', card.rules);
    const rulesLabel = doc.getElementById('level-panel-rules-label');
    if (rulesLabel) rulesLabel.hidden = card.rules.length === 0;
    const tipNode = doc.getElementById('level-panel-tip');
    if (tipNode) {
        tipNode.textContent = card.tip;
        tipNode.hidden = !card.tip;
    }
    renderOdysseyPanelCharms(doc, level, charms);
    renderRecords(doc, level, summary.best ? doc.getElementById('level-panel-best') : null);
    if (!summary.best) {
        const best = doc.getElementById('level-panel-best');
        if (best) best.hidden = true;
    }

    // One action in one place: Play for an orb that is open, the way back to play for one that
    // is not. The travel is the map's own (odyssey-map-input.js); it never launches an orb.
    const playBtn = doc.getElementById('level-panel-play-btn');
    if (playBtn) {
        playBtn.disabled = !unlocked;
        playBtn.hidden = action.kind !== 'play';
        playBtn.textContent = describeOdysseyPanelPlayLabel({ completion, unlocked });
    }
    const travelBtn = doc.getElementById('level-panel-travel-btn');
    if (travelBtn) {
        travelBtn.hidden = action.kind !== 'travel';
        travelBtn.textContent = action.label;
        travelBtn.title = action.title;
        travelBtn.setAttribute?.('aria-label', action.title || action.label);
    }

    // A new orb starts its reading at the top, and its card settles in (a panel that was hidden
    // plays its entrance as it shows).
    if (panel?.dataset && panel.dataset.levelId !== String(level.id)) {
        const body = panel.querySelector?.('.level-panel__body') || doc.getElementById('level-panel-story');
        if (body) body.scrollTop = 0;
        panel.dataset.levelId = String(level.id);
        restartEntrance(panel);
    }
}
