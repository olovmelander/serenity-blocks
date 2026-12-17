import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    createBoardInfoOverlay, describeOdysseyMapJourney, renderOdysseyMapHeader, scheduleOdysseyMapHeader,
} from '../../src/ui/odyssey/BoardInfoOverlay.js';
import {
    describeOdysseyPanelOrbState, describeOdysseyPanelPlayLabel, renderOdysseyLevelPanel, resetOdysseyPanelPlay,
} from '../../src/ui/odyssey/odyssey-level-panel.js';
import { renderOdysseyCharmHeader } from '../../src/ui/odyssey/odyssey-charm-copy.js';
import { odysseyCharmBagEntries } from '../../src/core/odyssey/odyssey-charm-bag.js';
import { buildOdysseyNavigatorModel } from '../../src/ui/odyssey/odyssey-navigator-model.js';
import { wearOdysseyChapter } from '../../src/ui/odyssey/odyssey-chapter-look.js';
import { LevelRegistry } from '../../src/core/odyssey/LevelRegistry.js';

// ---- A light DOM: elements with children, attributes, datasets, classes and listeners ----
function createElement(tagName) {
    const classes = new Set();
    const element = {
        tagName,
        children: [],
        attributes: {},
        dataset: {},
        style: { setProperty(key, value) { this[key] = value; } },
        textContent: '',
        innerHTML: '',
        hidden: false,
        disabled: false,
        offsetWidth: 0,
        scrollTop: 0,
        get className() { return [...classes].join(' '); },
        set className(value) {
            classes.clear();
            String(value).split(/\s+/).filter(Boolean).forEach((name) => classes.add(name));
        },
        classList: {
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
            contains: (name) => classes.has(name),
            toggle: (name, force = !classes.has(name)) => {
                if (force) classes.add(name);
                else classes.delete(name);
                return force;
            },
        },
        appendChild(child) { this.children.push(child); return child; },
        append(...children) { this.children.push(...children); },
        prepend(...children) { this.children.unshift(...children); },
        replaceChildren(...children) { this.children = children; },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        getAttribute(name) { return this.attributes[name] ?? null; },
        addEventListener: vi.fn(),
        querySelector: (selector) => (selector === 'img'
            ? element.children.flatMap((n) => n.children).find((n) => n.src) : null),
    };
    return element;
}

const PANEL_IDS = [
    'level-panel-state', 'level-panel-horizon', 'level-panel-scene',
    'odyssey-level-panel', 'level-panel-kind', 'level-panel-number', 'level-panel-name',
    'level-panel-chapter', 'level-panel-description', 'level-panel-stars', 'level-panel-charm-hint',
    'level-panel-summary', 'level-panel-kicker', 'level-panel-goal', 'level-panel-notes', 'level-panel-best',
    'level-panel-story', 'level-panel-star-goals-label', 'level-panel-star-goals', 'level-panel-rules-label',
    'level-panel-rules', 'level-panel-tip', 'level-panel-play-btn', 'level-panel-travel-btn', 'level-panel-fold',
    'level-panel-fold-label', 'odyssey-map-meter',
];
const HEADER_IDS = [
    'odyssey-map-header', 'odyssey-map-stars', 'odyssey-map-max-stars', 'odyssey-map-cleared', 'odyssey-map-total-orbs',
    'odyssey-map-chapter', 'odyssey-map-total-chapters', 'odyssey-map-meter',
];

function createDocument(ids) {
    const map = new Map(ids.map((id) => [id, createElement(id.endsWith('btn') ? 'button' : 'div')]));
    return {
        map,
        createElement,
        getElementById: (id) => map.get(id) || null,
    };
}

/** A journey with the first `cleared` orbs done (two stars each) and the next one open. */
function journeyMode(cleared) {
    const levelRegistry = new LevelRegistry();
    const odysseyState = {
        getProgressSummary: () => ({ currentLevel: cleared + 1, totalStars: cleared * 2, maxStars: 180 }),
        isLevelUnlocked: (id) => id <= cleared + 1,
        isLevelCompleted: (id) => id <= cleared,
        getLevelStars: (id) => (id <= cleared ? 2 : 0),
        getLevelCompletion: (id) => (id <= cleared ? { stars: 2 } : null),
    };
    return { odysseyState, levelRegistry };
}

const registry = new LevelRegistry();
const level = (id) => registry.resolveLevelPresentation(id);
const bossId = registry.getLevelsInChapter(3).map((entry) => entry.id).find((id) => level(id).chapterBoss);
const rivalId = registry.getLevelsInChapter(3).map((entry) => entry.id).find((id) => level(id).mechanics?.versus);

describe('Odyssey map overlay: the shell', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('docks a short card: a head, one answer, Details that opens over it and the action at the foot', () => {
        vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', querySelector: () => null }) });
        const { overlay } = createBoardInfoOverlay();
        const html = overlay.innerHTML;
        // Compact first; the world's orb is the portrait, so the card carries no second one.
        expect(html).toContain('aria-labelledby="level-panel-name" data-view="compact"');
        expect(html).not.toContain('id="level-panel-art"');
        const at = (needle) => html.indexOf(needle);
        const order = ['id="level-panel-scene"', 'id="level-panel-close"', 'id="level-panel-name"', 'id="level-panel-stars"',
            'id="level-panel-summary"', 'id="level-panel-goal"', 'id="level-panel-story"', 'id="level-panel-star-goals"',
            'id="level-panel-rules"', 'id="level-panel-more"', 'id="level-panel-tip"', 'id="level-panel-charm-hint"',
            'id="level-panel-records"', 'id="level-panel-play-btn"', 'id="level-panel-travel-btn"', 'id="level-panel-fold"'];
        order.forEach((needle) => expect(at(needle), needle).toBeGreaterThan(-1));
        expect(order.map(at)).toEqual([...order.map(at)].sort((left, right) => left - right));
        // Details starts shut, names what it opens, and can be focused to be read with the keys.
        expect(html).toMatch(/id="level-panel-story" class="level-panel__body" tabindex="0" aria-label="Orb details" hidden/);
        expect(html).toMatch(/id="level-panel-fold" type="button" aria-controls="level-panel-story" aria-expanded="false"/);
        // A locked orb's action is a travel (End), never a launch; it starts away.
        expect(html).toMatch(/id="level-panel-travel-btn"[^>]*aria-keyshortcuts="End" hidden/);
        expect(html).toContain('aria-label="Hide the card and view the map"');
        // The scenery stays with the Atlas; here it is text for a screen reader, with the chapter.
        expect(html).toContain('id="level-panel-description" class="sb-sr-only"');
        expect(html).toContain('id="level-panel-chapter" class="sb-sr-only"');
        // The map's keys and the flow preference keep a place on the map, with the optional reading.
        expect(at('id="level-panel-more"')).toBeLessThan(at('class="sb-hints level-nav-hint"'));
        expect(at('class="sb-hints level-nav-hint"')).toBeLessThan(at('id="level-panel-play-btn"'));
        // Every key has its controller button beside it.
        ['←', '→', '↑', '↓'].forEach((key) => expect(html).toContain(`<kbd class="sb-kbd" data-key>${key}</kbd>`));
        ['◀', '▶', '▲', '▼'].forEach((pad) => expect(html).toContain(`<kbd class="sb-kbd" data-pad>${pad}</kbd>`));
        // The header's figures and meter, with the mode's lines kept for it to write into.
        ['odyssey-map-stars', 'odyssey-map-cleared', 'odyssey-map-chapter', 'odyssey-map-meter',
            'odyssey-header-stars', 'odyssey-header-progress', 'odyssey-header-charms']
            .forEach((id) => expect(html).toContain(`id="${id}"`));
        expect(html).toContain('data-journey="pending"');
        expect(html).toContain('id="odyssey-map-stops"');
        expect(html).toContain('aria-keyshortcuts="End"');
    });
});

describe('Odyssey map header: the journey in figures and cells', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('counts stars, orbs cleared and the chapter the journey is in, every orb a cell', () => {
        const journey = describeOdysseyMapJourney(buildOdysseyNavigatorModel(journeyMode(16)));
        expect(journey).toMatchObject({
            stars: 32, maxStars: 180, cleared: 16, totalOrbs: registry.getTotalLevels(), totalChapters: 8,
        });
        expect(journey.chapter).toBe(registry.resolveLevelPresentation(17).chapter);
        const cells = journey.chapters.flatMap((chapter) => chapter.cells);
        expect(cells).toHaveLength(registry.getTotalLevels());
        expect(cells.filter((state) => state === 'cleared')).toHaveLength(16);
        expect(cells[16]).toBe('next');
        expect(cells.slice(17).every((state) => state === 'locked')).toBe(true);
        expect(journey.chapters[0].state).toBe('complete');
    });

    it('draws the figures and the meter, then lets them stand in for the mode’s lines', () => {
        const doc = createDocument(HEADER_IDS);
        vi.stubGlobal('document', doc);
        const journey = renderOdysseyMapHeader(journeyMode(3), doc);
        const text = (id) => doc.map.get(id).textContent;
        expect([text('odyssey-map-stars'), text('odyssey-map-max-stars')]).toEqual(['6', '180']);
        expect([text('odyssey-map-cleared'), text('odyssey-map-total-orbs')]).toEqual(['3', String(journey.totalOrbs)]);
        expect([text('odyssey-map-chapter'), text('odyssey-map-total-chapters')]).toEqual(['1', '8']);
        const groups = doc.map.get('odyssey-map-meter').children;
        expect(groups).toHaveLength(8);
        expect(groups[0].dataset).toMatchObject({ odyChapter: '1', state: 'current' });
        expect(groups[0].children.map((cell) => cell.dataset.state))
            .toEqual(['cleared', 'cleared', 'cleared', 'next', 'locked']);
        expect(groups[1].dataset.state).toBe('locked');
        // The header wears the chapter the WORLD shows (its overlay's, odyssey-chapter-look.js), so it
        // names none of its own: the chapter the journey has reached is only a figure in it.
        expect(doc.map.get('odyssey-map-header').dataset).toMatchObject({ journey: 'ready' });
        expect(doc.map.get('odyssey-map-header').dataset.odyChapter).toBeUndefined();
    });

    it('leaves the mode’s lines in place when the journey cannot be read', () => {
        const doc = createDocument(HEADER_IDS);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        expect(renderOdysseyMapHeader({ odysseyState: {}, levelRegistry: {} }, doc)).toBeNull();
        expect(renderOdysseyMapHeader(null, doc)).toBeNull();
        expect(doc.map.get('odyssey-map-header').dataset.journey).toBeUndefined();
        warn.mockRestore();
        // A document whose nodes cannot hold children still gets its figures.
        const sparse = { getElementById: (id) => (id === 'odyssey-map-stars' ? { textContent: '' } : null) };
        expect(() => renderOdysseyMapHeader(journeyMode(0), sparse)).not.toThrow();
    });

    it('moves the location marker independently of the return orb and keeps focus targets across refreshes', () => {
        const doc = createDocument([...HEADER_IDS, 'odyssey-board-overlay', 'odyssey-map-stops',
            'odyssey-map-place', 'odyssey-map-current', 'odyssey-map-orb-name', 'odyssey-map-return-label']);
        doc.baseURI = 'https://example.test/serenity-blocks/';
        doc.createElement = (tag) => ({ ...createElement(tag), querySelector: () => ({}) });
        const current = doc.getElementById('odyssey-map-current');
        const mode = journeyMode(8);
        renderOdysseyMapHeader(mode, doc);
        const stops = doc.getElementById('odyssey-map-stops').children;
        expect(stops).toHaveLength(8);
        expect(stops[1].getAttribute('aria-current')).toBe('location');
        expect(stops[4].getAttribute('aria-label')).toContain('Preview chapter 5, Sky, orb 27, locked');
        expect(stops[4].style['--map-landscape']).toContain('/serenity-blocks/assets/odyssey/atlas/5.webp');
        wearOdysseyChapter(5, doc);
        expect(stops[1].getAttribute('aria-current')).toBe('false');
        expect(stops[4].getAttribute('aria-current')).toBe('location');
        expect(doc.getElementById('odyssey-map-place').textContent).toBe('Sky');
        const same = stops[4];
        renderOdysseyMapHeader(mode, doc);
        expect(stops[4]).toBe(same);
        expect(doc.getElementById('odyssey-map-chapter').textContent).toBe('5');
        expect(current.dataset.orb).toBe('9');
        expect(doc.getElementById('odyssey-map-orb-name').textContent).toBe('Tarn of Wisps');
        const finished = journeyMode(60);
        finished.odysseyState.getProgressSummary = () => ({ currentLevel: 60, totalStars: 120, maxStars: 180 });
        renderOdysseyMapHeader(finished, doc);
        expect(doc.getElementById('odyssey-map-return-label').textContent).toBe('Final orb 60');
        expect(current.dataset.orb).toBe('60');
    });

    it('draws at most once a frame, from the latest journey asked for', () => {
        vi.useFakeTimers();
        vi.stubGlobal('requestAnimationFrame', undefined);
        const doc = createDocument(HEADER_IDS);
        vi.stubGlobal('document', doc);
        const early = journeyMode(1);
        const late = journeyMode(3);
        const earlyRead = vi.spyOn(early.odysseyState, 'isLevelUnlocked');
        scheduleOdysseyMapHeader(early, doc);
        scheduleOdysseyMapHeader(late, doc);
        expect(doc.map.get('odyssey-map-cleared').textContent).toBe('');
        vi.runAllTimers();
        expect(earlyRead).not.toHaveBeenCalled();
        expect(doc.map.get('odyssey-map-cleared').textContent).toBe('3');
        vi.useRealTimers();
    });
});

describe('Odyssey map header: the charm chip', () => {
    beforeEach(() => vi.stubGlobal('document', { createElement }));
    afterEach(() => vi.unstubAllGlobals());

    const bag = (counts) => odysseyCharmBagEntries({
        bag: {
            tide: 0, 'still-air': 0, 'long-breath': 0, hearth: 0, ...counts,
        },
    });

    it('names itself, then shows each charm held as its icon, with a count from two up', () => {
        const chip = createElement('button');
        renderOdysseyCharmHeader(bag({ tide: 2, hearth: 1 }), chip);
        const [label, ...items] = chip.children;
        expect(label.className).toBe('odyssey-map-charms__label');
        expect(label.textContent).toBe('Charms');
        expect(items.map((item) => item.children[0].dataset.charm)).toEqual(['tide', 'hearth']);
        // One charm is its icon alone, as the reward names it and the HUD's tile shows it.
        expect(items.map((item) => item.children[1]?.textContent)).toEqual(['×2', undefined]);
        expect(chip.dataset.empty).toBe('false');
        expect(chip.attributes['aria-label']).toBe('Charms: 2 Tide, 1 Hearth');
    });

    it('says one charm in the singular, where a narrow header shows the count beside the word', () => {
        const chip = createElement('button');
        renderOdysseyCharmHeader(bag({ hearth: 1 }), chip);
        expect(chip.children[0].textContent).toBe('Charm');
        expect(chip.dataset.count).toBe('1');
        renderOdysseyCharmHeader(bag({ hearth: 2 }), chip);
        expect(chip.children[0].textContent).toBe('Charms');
        expect(chip.dataset.count).toBe('2');
    });

    it('says an empty bag plainly', () => {
        const chip = createElement('button');
        renderOdysseyCharmHeader([], chip);
        expect(chip.children.map((part) => part.textContent)).toEqual(['Charms', 'None yet']);
        expect(chip.dataset.empty).toBe('true');
        expect(chip.attributes['aria-label']).toBe('Charms: none yet');
        expect(chip.title).toContain('Clearing an orb leaves you a charm');
    });
});

describe('Odyssey map orb card: one answer first, the rest in Details', () => {
    let doc;
    beforeEach(() => {
        doc = createDocument(PANEL_IDS);
        vi.stubGlobal('document', doc);
    });
    afterEach(() => vi.unstubAllGlobals());

    const node = (id) => doc.map.get(id);
    const lines = (id) => node(id).children.map((item) => item.textContent);
    const goals = () => node('level-panel-star-goals').children.map((item) => ({
        text: item.children[1].textContent,
        note: item.children[2]?.textContent || '',
        earned: item.className === 'is-earned',
    }));

    it('names the orb’s state the navigator’s way', () => {
        expect(describeOdysseyPanelOrbState({ completion: { stars: 1 }, unlocked: true })).toBe('cleared');
        expect(describeOdysseyPanelOrbState({ unlocked: true })).toBe('next');
        expect(describeOdysseyPanelOrbState({ unlocked: false })).toBe('locked');
        expect(describeOdysseyPanelOrbState()).toBe('locked');
    });

    it('heads the card with the orb’s own artwork in its chapter’s light, its state and its stars', () => {
        renderOdysseyLevelPanel({
            level: level(8), completion: { stars: 2 }, unlocked: true, chapterName: 'Deep Ocean',
        }, doc);
        const panel = node('odyssey-level-panel');
        expect(panel.dataset).toMatchObject({
            odyChapter: String(level(8).chapter), state: 'cleared', levelId: '8', view: 'compact',
        });
        expect(panel.classList.contains('is-entering')).toBe(true);
        // A wide crop of the orb's thumbnail, and the chapter's horizon beside the stars.
        expect(node('level-panel-scene').style['--card-art']).toMatch(/^url\(".+"\)$/);
        expect(node('level-panel-horizon').innerHTML).toContain('ody-horizon');
        expect(node('level-panel-number').textContent).toBe('Orb 8');
        expect(node('level-panel-state').textContent).toBe('Cleared');
        expect(node('level-panel-name').textContent).toBe(level(8).name);
        expect(node('level-panel-chapter').textContent).toBe('Chapter 2: Deep Ocean');
        expect(node('level-panel-description').textContent).toBe(level(8).metadata.description);
        const [row] = node('level-panel-stars').children;
        expect(row.className).toBe('sb-star-row level-panel__star-row');
        expect(row.children.map((star) => star.className)).toEqual([
            'sb-ody-star is-earned', 'sb-ody-star is-earned', 'sb-ody-star',
        ]);
        expect(node('level-panel-stars').attributes['aria-label']).toBe('2 of 3 stars earned');
        expect(node('level-panel-play-btn')).toMatchObject({ disabled: false, hidden: false, textContent: 'Play again' });
        expect(node('level-panel-travel-btn').hidden).toBe(true);
    });

    it('opens on the goal and the rule that changes the first move (Nimbus Veil)', () => {
        renderOdysseyLevelPanel({ level: level(30), unlocked: true }, doc);
        expect(node('level-panel-state').textContent).toBe('Open');
        expect(node('level-panel-kicker').textContent).toBe('Goal');
        expect(node('level-panel-goal').textContent).toBe('Trigger 10 cascades');
        expect(lines('level-panel-notes')).toEqual(['A cascade counts when falling blocks clear again.']);
        expect(node('level-panel-notes').hidden).toBe(false);
        expect(node('level-panel-play-btn')).toMatchObject({ disabled: false, hidden: false, textContent: 'Play' });
        // Details: the goal, then each star in the rail's words, a choice of bonuses spelled out.
        expect(goals()).toEqual([
            { text: 'Trigger 10 cascades', note: '', earned: false },
            { text: 'Clear + 3-wave chain', note: '', earned: false },
            { text: 'Two stars + either bonus', note: 'Reach a 4-wave chain or finish within 70 pieces.', earned: false },
        ]);
        expect(node('level-panel-star-goals').children.map((goal) => goal.children[0].children.length)).toEqual([1, 2, 3]);
        expect(node('level-panel-star-goals').children[2].children[0].attributes['aria-label']).toBe('3 stars');
        expect(lines('level-panel-rules')).toEqual([
            'A cascade counts when falling blocks clear again.', '27-row well · 3 rows to dig through.',
        ]);
        expect(node('level-panel-rules-label').hidden).toBe(false);
        expect(node('level-panel-tip')).toMatchObject({ hidden: false, textContent: level(30).metadata.tip });
    });

    it('tells a replay everything the next star asks for, in one attempt (Ashen Dawn)', () => {
        renderOdysseyLevelPanel({ level: level(1), completion: { stars: 2 }, unlocked: true }, doc);
        expect(node('level-panel-kicker').textContent).toBe('For three stars');
        expect(node('level-panel-goal').textContent).toBe('Clear 20 lines by 1:05');
        expect(lines('level-panel-notes')).toEqual(['No single-line clears.']);
        expect(goals().map((goal) => goal.earned)).toEqual([true, true, false]);
        expect(goals().map((goal) => goal.text)).toEqual([
            'Clear 20 lines', 'Finish by 1:25', 'Finish by 1:05 + no single-line clears',
        ]);
        // One star in the save: the second is next, and it asks for less.
        renderOdysseyLevelPanel({ level: level(1), completion: { stars: 1 }, unlocked: true }, doc);
        expect(node('level-panel-kicker').textContent).toBe('For two stars');
        expect(node('level-panel-goal').textContent).toBe('Clear 20 lines by 1:25');
        expect(node('level-panel-notes').hidden).toBe(true);
    });

    it('rests on the goal once every star is earned, with room for a verified best', () => {
        renderOdysseyLevelPanel({ level: level(1), completion: { stars: 3 }, unlocked: true }, doc);
        expect(node('level-panel-kicker').textContent).toBe('All stars earned');
        expect(node('level-panel-goal').textContent).toBe('Clear 20 lines');
        expect(goals().every((goal) => goal.earned)).toBe(true);
        // No record is known here: the line stays away rather than showing an empty field.
        expect(node('level-panel-best').hidden).toBe(true);
        expect(node('level-panel-play-btn').textContent).toBe('Play again');
    });

    it('previews a locked orb: its goal with the time limit, what opens it, and the way back to play', () => {
        const current = level(30);
        renderOdysseyLevelPanel({
            level: level(31), previousLevel: level(30), unlocked: false, currentLevel: current,
        }, doc);
        expect(node('odyssey-level-panel').dataset.state).toBe('locked');
        expect(node('level-panel-state').textContent).toBe('Locked');
        expect(node('level-panel-kicker').textContent).toBe('Goal preview');
        expect(node('level-panel-goal').textContent).toBe('Clear 4 Quads in 2:30');
        expect(lines('level-panel-notes')).toEqual(['Finish Nimbus Veil to unlock this orb.']);
        // Play is away; the action travels to the orb that waits, and says which.
        expect(node('level-panel-play-btn')).toMatchObject({ disabled: true, hidden: true, textContent: 'Locked' });
        expect(node('level-panel-travel-btn')).toMatchObject({ hidden: false, textContent: 'Go to orb 30' });
        expect(node('level-panel-travel-btn').attributes['aria-label']).toBe('Go to current orb 30 · Nimbus Veil');
        // The star deadlines stay with their tiers, apart from the orb's own limit.
        expect(goals().map((goal) => goal.text)).toEqual(['Clear 4 Quads in 2:30', 'Finish by 1:10', 'Finish by 0:50']);

        // Several orbs ahead: the orb that opens it, and separately the one that can be played.
        renderOdysseyLevelPanel({
            level: level(33), previousLevel: level(32), unlocked: false, currentLevel: current,
        }, doc);
        expect(lines('level-panel-notes')).toEqual([
            `Finish ${level(32).name} to unlock this orb.`, 'Your current orb is 30 · Nimbus Veil.',
        ]);
        expect(node('level-panel-travel-btn').textContent).toBe('Go to orb 30');
    });

    it('keeps the boss, rival and showcase marks, and says when play goes on past the goal', () => {
        renderOdysseyLevelPanel({ level: level(bossId), unlocked: true }, doc);
        expect(node('odyssey-level-panel').dataset).toMatchObject({ state: 'next', kind: 'boss' });
        expect(node('level-panel-kind')).toMatchObject({ hidden: false, textContent: 'Chapter boss' });
        // The Singularity is both the chapter's boss and a showcase.
        renderOdysseyLevelPanel({ level: level(47), unlocked: true }, doc);
        expect(node('level-panel-kind')).toMatchObject({ hidden: false, textContent: 'Chapter boss · Showcase' });

        renderOdysseyLevelPanel({ level: level(rivalId), unlocked: true }, doc);
        expect(node('level-panel-kind').dataset.kind).toBe('rival');
        expect(node('level-panel-kind').textContent).toBe(`Rival duel · ${level(rivalId).mechanics.versus.botName}`);
        expect(node('level-panel-goal').textContent).toBe(`Defeat ${level(rivalId).mechanics.versus.botName} · First to 3 knockouts`);
        expect(lines('level-panel-notes')).toEqual(['Clear 2+ lines to attack. Rival top-outs score knockouts.']);

        // Ice Halo is a showcase: its stars lie past the goal.
        renderOdysseyLevelPanel({ level: level(32), completion: { stars: 1 }, unlocked: true }, doc);
        expect(node('level-panel-kind')).toMatchObject({ hidden: false, textContent: 'Showcase' });
        expect(node('level-panel-goal').textContent).toBe('Trigger 18 cascades');
        expect(lines('level-panel-notes')).toEqual(['Play on after the goal to earn more stars.']);
        expect(lines('level-panel-rules')[0])
            .toBe('After the goal, keep playing for stars until you choose Finish orb or top out.');

        renderOdysseyLevelPanel({ level: level(12), unlocked: true }, doc);
        expect(node('level-panel-kind')).toMatchObject({ hidden: true, textContent: '' });
    });

    it('keeps the picture of an orb drawn again, and lights its chapter on the header’s meter', () => {
        const meter = node('odyssey-map-meter');
        meter.children = [1, 2, 3].map((id) => {
            const group = createElement('span');
            group.dataset.odyChapter = String(id);
            return group;
        });
        renderOdysseyLevelPanel({ level: level(12), unlocked: true }, doc);
        const scene = node('level-panel-scene');
        const setProperty = vi.spyOn(scene.style, 'setProperty');
        const panel = node('odyssey-level-panel');
        panel.classList.remove('is-entering');
        renderOdysseyLevelPanel({ level: level(12), unlocked: true }, doc);
        expect(setProperty).not.toHaveBeenCalled();
        // The same orb again does not replay the entrance.
        expect(panel.classList.contains('is-entering')).toBe(false);
        expect(meter.children.map((group) => group.classList.contains('is-selected')))
            .toEqual([1, 2, 3].map((id) => id === level(12).chapter));
        // Another orb takes its own picture, and its reading starts at the top.
        node('level-panel-story').scrollTop = 120;
        renderOdysseyLevelPanel({ level: level(13), unlocked: true }, doc);
        expect(setProperty).toHaveBeenCalledOnce();
        expect(node('level-panel-story').scrollTop).toBe(0);
        expect(panel.classList.contains('is-entering')).toBe(true);
    });

    it('draws every orb of the journey in every state, with one action and a filled answer', () => {
        const current = level(1);
        const cases = [
            { unlocked: true },
            { unlocked: true, completion: { stars: 1 } },
            { unlocked: true, completion: { stars: 2 } },
            { unlocked: true, completion: { stars: 3 } },
            { unlocked: false, currentLevel: current },
        ];
        Array.from({ length: registry.getTotalLevels() }, (_, index) => index + 1).forEach((id) => {
            const orb = level(id);
            const previousLevel = registry.getPreviousLevel(id);
            cases.forEach((state) => {
                renderOdysseyLevelPanel({ level: orb, previousLevel, ...state }, doc);
                const label = `orb ${id} ${JSON.stringify(state.completion || state.unlocked)}`;
                expect(node('level-panel-goal').textContent, label).toBeTruthy();
                expect(node('level-panel-kicker').textContent, label).toBeTruthy();
                expect(goals(), label).toHaveLength(3);
                goals().forEach((goal) => expect(goal.text, label).toBeTruthy());
                // Exactly one action shows: Play for an orb that is open, the travel for one that is not.
                expect(node('level-panel-play-btn').hidden, label).toBe(!state.unlocked);
                expect(node('level-panel-travel-btn').hidden, label).toBe(state.unlocked);
                expect(node('level-panel-name').textContent, label).toBe(orb.pathLabel || orb.name);
            });
        });
    });
});

describe('Odyssey map orb panel: Play after a launch that did not start', () => {
    const playButton = (text) => {
        const classes = new Set(['level-play-btn', 'clicked']);
        const classList = { remove: (name) => classes.delete(name), has: (name) => classes.has(name) };
        return { textContent: text, classList };
    };

    it('says Play, Play again or Locked for the orb', () => {
        expect(describeOdysseyPanelPlayLabel({ unlocked: false })).toBe('Locked');
        expect(describeOdysseyPanelPlayLabel({ completion: { stars: 1 } })).toBe('Play again');
        expect(describeOdysseyPanelPlayLabel()).toBe('Play');
    });

    it('lets go of the press and gives a cleared orb its Play again back', () => {
        const button = playButton('Setting out');
        const doc = { getElementById: (id) => (id === 'level-panel-play-btn' ? button : null) };
        resetOdysseyPanelPlay(doc, 4, { getLevelCompletion: (id) => (id === 4 ? { stars: 2 } : null) });
        expect(button.textContent).toBe('Play again');
        expect(button.classList.has('clicked')).toBe(false);
        resetOdysseyPanelPlay(doc, 5, { getLevelCompletion: () => null });
        expect(button.textContent).toBe('Play');
        button.textContent = 'Setting out';
        resetOdysseyPanelPlay(doc, null, {});
        expect(button.textContent).toBe('Setting out');
        expect(() => resetOdysseyPanelPlay({ getElementById: () => null }, 4, {})).not.toThrow();
    });
});
