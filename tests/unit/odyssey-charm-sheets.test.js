import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { createJourneyFlowOverlay } from '../../src/ui/odyssey/JourneyFlowOverlay.js';
import { createFailureModal } from '../../src/ui/odyssey/FailureModal.js';
import { createResultsModal } from '../../src/ui/odyssey/ResultsModal.js';
import { renderOdysseyLevelPanel } from '../../src/ui/odyssey/odyssey-level-panel.js';
import { createBoardInfoOverlay } from '../../src/ui/odyssey/BoardInfoOverlay.js';
import { ODYSSEY_FIRST_ARRIVAL_NOTES } from '../../src/ui/odyssey/odyssey-first-arrival.js';
import {
    createOdysseyCharmPrompt, describeOdysseyCharmHeader, describeOdysseyCharmPity, describeOdysseyCharmPrompt,
    describeOdysseyCharmsFound, describeOdysseyPanelCharms, renderOdysseyCharmHeader,
} from '../../src/ui/odyssey/odyssey-charm-copy.js';
import { odysseyCharmBagEntries } from '../../src/core/odyssey/odyssey-charm-bag.js';
import { getLevelById } from '../../src/core/odyssey/data/levels.js';
import { csIcon } from '../../src/ui/components/cosmic-icons.js';
import { CHAPTER_CONFIGS } from '../../src/core/odyssey/data/chapters.js';

const bag = (counts) => odysseyCharmBagEntries({
    bag: {
        tide: 0, 'still-air': 0, 'long-breath': 0, hearth: 0, ...counts,
    },
});

describe('Odyssey charm copy: the words the sheets and the map use', () => {
    it('counts the bag in the map header and names every charm held in the tooltip', () => {
        expect(describeOdysseyCharmHeader([])).toEqual({
            text: 'No charms yet',
            title: 'Clearing an orb leaves you a charm to use during an orb.',
        });
        expect(describeOdysseyCharmHeader(bag({ tide: 1 })).text).toBe('1 charm');
        const five = describeOdysseyCharmHeader(bag({ tide: 2, hearth: 3 }));
        expect(five.text).toBe('5 charms');
        expect(five.title.split('\n')).toEqual([
            'Tide ×2 · clears the bottom 4 rows. Once an attempt.',
            'Hearth ×3 · arm it, and your next top-out clears the well instead of ending the orb.',
        ]);
        const node = { textContent: '', title: '' };
        renderOdysseyCharmHeader(bag({ 'still-air': 1 }), node);
        // One charm is said without a count, as the reward and the HUD's tile say it.
        expect(node).toEqual({ textContent: '1 charm', title: 'Still Air · slows the fall for 20 seconds.' });
        expect(() => renderOdysseyCharmHeader([], null)).not.toThrow();
    });

    it('says what a clear left, and teaches a charm the journey had never held', () => {
        expect(describeOdysseyCharmsFound(null)).toBeNull();
        expect(describeOdysseyCharmsFound({ charmsFound: [] })).toBeNull();
        expect(describeOdysseyCharmsFound({ charmsFound: ['bogus'] })).toBeNull();
        // A charm held before is named and nothing more.
        expect(describeOdysseyCharmsFound({ charmsFound: ['tide'] })).toEqual({
            text: 'Found: Tide', lessons: [], ids: ['tide'], words: ['Found: Tide'],
        });
        // Two new charms, in the order of their keys and of the HUD's tiles whatever order they
        // dropped in: each with its name, its key and what it does.
        expect(describeOdysseyCharmsFound({ charmsFound: ['hearth', 'tide'], charmsNew: ['hearth', 'tide'] })).toEqual({
            text: 'Found: Tide · Hearth',
            lessons: [
                {
                    id: 'tide', name: 'Tide', key: '1', rule: 'Clears the bottom 4 rows. Once an attempt.',
                },
                {
                    id: 'hearth',
                    name: 'Hearth',
                    key: '4',
                    rule: 'Arm it, and your next top-out clears the well instead of ending the orb.',
                },
            ],
            ids: ['tide', 'hearth'],
            words: [
                'Found: Tide · Hearth',
                'Tide. Clears the bottom 4 rows. Once an attempt. Press 1 or tap it during an orb.',
                'Hearth. Arm it, and your next top-out clears the well instead of ending the orb. '
                    + 'Press 4 or tap it during an orb.',
            ],
        });
        // Only the new one is taught when another was held before.
        expect(describeOdysseyCharmsFound({ charmsFound: ['long-breath', 'tide'], charmsNew: ['long-breath'] })
            .lessons.map((lesson) => [lesson.name, lesson.rule])).toEqual([
            ['Long Breath', 'Adds 30 seconds to the orb\'s time limit, not to its star times.'],
        ]);
    });

    it('counts a charm found twice as the bag does, with one icon and one lesson', () => {
        expect(describeOdysseyCharmsFound({ charmsFound: ['hearth', 'hearth'] })).toEqual({
            text: 'Found: Hearth ×2', lessons: [], ids: ['hearth'], words: ['Found: Hearth ×2'],
        });
        expect(describeOdysseyCharmsFound({ charmsFound: ['hearth', 'hearth'], charmsNew: ['hearth'] }).lessons)
            .toHaveLength(1);
    });

    it('says how a charm is used on the device in hand: its key, the controller\'s button, or a tap', () => {
        const made = [];
        const doc = {
            createElement: (tagName) => {
                const node = {
                    tagName, className: '', textContent: '', dataset: {}, children: [],
                    appendChild(child) { this.children.push(child); return child; },
                };
                made.push(node);
                return node;
            },
        };
        const tide = { id: 'tide', key: '1' };
        expect(describeOdysseyCharmPrompt(tide)).toBe('Press 1 or tap it');
        expect(describeOdysseyCharmPrompt(null)).toBe('');
        // Keys: "Press 1". A touch screen shows "Tap it" in its place (keystone.css).
        const prompt = createOdysseyCharmPrompt(tide, { doc });
        expect(prompt.className).toBe('charm-prompt');
        const [keys, touch] = prompt.children;
        expect([keys.className, keys.textContent]).toEqual(['sb-when-keys', 'Press ']);
        expect(keys.children.map((cap) => [cap.tagName, cap.textContent, 'key' in cap.dataset])).toEqual([['kbd', '1', false]]);
        expect([touch.className, touch.textContent]).toEqual(['sb-when-touch', 'Tap it']);
        // A controller: the same button the HUD's tile wears, swapped in while the pad is the input.
        const pad = createOdysseyCharmPrompt(tide, { doc, padLabel: 'LB' }).children[0].children;
        expect(pad.map((cap) => [cap.textContent, Object.keys(cap.dataset)])).toEqual([['1', ['key']], ['LB', ['pad']]]);
        expect(createOdysseyCharmPrompt(null, { doc })).toBeNull();
        expect(createOdysseyCharmPrompt(tide, { doc: null })).toBeNull();
    });

    it('says which charm the third fall left and the key that uses it, in plain words', () => {
        expect(describeOdysseyCharmPity('long-breath'))
            .toBe('After three falls here, the road leaves you Long Breath. '
                + 'Press 3 for 30 more seconds on the time limit.');
        expect(describeOdysseyCharmPity('hearth'))
            .toBe('After three falls here, the road leaves you Hearth. Press 4 to arm it: your next top-out clears the well.');
        expect(describeOdysseyCharmPity('keel')).toBeNull();
        expect(describeOdysseyCharmPity(null)).toBeNull();
    });

    it('names the charms held that help on an orb for its panel, and why one held does not', () => {
        expect(describeOdysseyPanelCharms(bag({ tide: 2, 'long-breath': 1 }), getLevelById(15)))
            .toBe('Charms that help here: Tide ×2, Long Breath.');
        // Orb 1 has no time limit: Long Breath is held, and the card says why it does nothing here.
        expect(describeOdysseyPanelCharms(bag({ tide: 2, 'long-breath': 1 }), getLevelById(1)))
            .toBe('Charms that help here: Tide ×2. Long Breath waits: this orb has no time limit.');
        expect(describeOdysseyPanelCharms(bag({ 'long-breath': 3 }), getLevelById(1)))
            .toBe('Long Breath waits: this orb has no time limit.');
        expect(describeOdysseyPanelCharms([], getLevelById(15))).toBeNull();
        expect(describeOdysseyPanelCharms(null, getLevelById(15))).toBeNull();
    });

    it('leaves charms out of the first arrival: a charm is taught when the first one is found', () => {
        expect(ODYSSEY_FIRST_ARRIVAL_NOTES).toHaveLength(3);
        ODYSSEY_FIRST_ARRIVAL_NOTES.forEach((note) => {
            expect(note).not.toMatch(/charm|carry|draft/i);
        });
    });
});

// ---- A light DOM for the ceremony: elements with children, datasets, listeners and focus ----
function eventTarget(properties = {}) {
    const listeners = new Map();
    return {
        ...properties,
        addEventListener(type, listener) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(listener);
        },
        removeEventListener(type, listener) { listeners.get(type)?.delete(listener); },
        dispatch(type, detail = {}) {
            const event = {
                target: this, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...detail,
            };
            listeners.get(type)?.forEach((listener) => listener(event));
            return event;
        },
    };
}
function createElement(tagName) {
    return eventTarget({
        tagName,
        children: [],
        dataset: {},
        style: { setProperty: vi.fn() },
        textContent: '',
        className: '',
        hidden: false,
        isConnected: true,
        appendChild(child) { this.children.push(child); return child; },
        remove() { this.isConnected = false; },
        focus(options) { document.activeElement = this; this.focusOptions = options; },
    });
}
const nodes = (element) => [element, ...element.children.flatMap(nodes)];
const byClass = (root, className) => nodes(root).filter((node) => node.className === className);
const stubDocument = () => {
    const body = createElement('body');
    vi.stubGlobal('document', eventTarget({
        createElement, body, activeElement: null, hidden: false, hasFocus: () => true,
    }));
    vi.stubGlobal('window', eventTarget({ innerHeight: 900 }));
    return body;
};

describe('Odyssey charms on the ceremony', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        stubDocument();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });
    const completion = (results) => createJourneyFlowOverlay({
        variant: 'completion',
        level: getLevelById(1),
        nextLevel: getLevelById(2),
        chapter: CHAPTER_CONFIGS[0],
        results,
        autoContinue: true,
    });
    const base = {
        stars: 2, score: 1000, time: 60, lines: 20,
    };

    it('names what the clear left under the stars, teaches a charm never held before, and waits to be read', () => {
        const plain = completion(base);
        expect(byClass(plain, 'ody-flow__found')).toHaveLength(0);
        const first = completion({
            ...base, stars: 3, charmsFound: ['hearth', 'tide'], charmsNew: ['tide', 'hearth'],
        });
        const found = byClass(first, 'ody-flow__found')[0];
        expect(found.children.map((node) => node.className))
            .toEqual(['ody-flow__found-line', 'ody-flow__lesson', 'ody-flow__lesson']);
        expect(found.dataset.lessons).toBe('2');
        const [line, tideLesson, hearthLesson] = found.children;
        // A lesson: the charm's name, what it does, then how to use it on the device in hand.
        expect(tideLesson.dataset.charm).toBe('tide');
        expect(tideLesson.children.map((node) => node.className))
            .toEqual(['ody-flow__lesson-name', 'ody-flow__lesson-rule', 'ody-flow__lesson-use']);
        expect(tideLesson.children.slice(0, 2).map((node) => node.textContent))
            .toEqual(['Tide', 'Clears the bottom 4 rows. Once an attempt.']);
        const [prompt, during] = tideLesson.children[2].children;
        expect(prompt.children.map((node) => node.className)).toEqual(['sb-when-keys', 'sb-when-touch']);
        expect(prompt.children[0].children[0].textContent).toBe('1');
        expect(during.textContent).toBe(' during an orb.');
        expect(hearthLesson.children[0].textContent).toBe('Hearth');
        // One live icon per charm found (its glyph until the first frame), then the words without a glyph of their own.
        expect(line.children.map((node) => node.dataset.charm)).toEqual(['tide', 'hearth', undefined]);
        expect(line.children.map((node) => node.className)).toEqual(['charm-sprite', 'charm-sprite', '']);
        expect(line.children[0].children.map((node) => node.className)).toEqual(['charm-sprite__canvas', 'charm-sprite__glyph']);
        expect(line.children.map((node) => node.textContent)).toEqual(['', '', 'Found: Tide · Hearth']);
        expect(first.autoContinueMs).toBeGreaterThan(plain.autoContinueMs);
        // Two of one charm: one icon, counted as the bag counts it.
        const twice = completion({ ...base, stars: 3, charmsFound: ['hearth', 'hearth'] });
        const twiceLine = byClass(twice, 'ody-flow__found')[0].children[0];
        expect(twiceLine.children.map((node) => node.dataset.charm)).toEqual(['hearth', undefined]);
        expect(twiceLine.children[1].textContent).toBe('Found: Hearth ×2');
        // A charm held before: its line, no lesson.
        const later = completion({ ...base, charmsFound: ['still-air'] });
        expect(byClass(later, 'ody-flow__found')[0].children).toHaveLength(1);
        expect(byClass(later, 'ody-flow__found')[0].children[0].children.map((node) => node.textContent))
            .toEqual(['', 'Found: Still Air']);
        expect(later.autoContinueMs).toBeLessThan(first.autoContinueMs);
        // A chapter arrival carries no charm block and no pending choice.
        const arrival = createJourneyFlowOverlay({
            variant: 'chapter', nextLevel: getLevelById(1), chapter: CHAPTER_CONFIGS[0], orientation: ODYSSEY_FIRST_ARRIVAL_NOTES,
        });
        expect(nodes(arrival).map((node) => node.textContent).join(' ')).not.toMatch(/charm/i);
        expect(byClass(arrival, 'ody-flow__charms')).toHaveLength(0);
        expect(arrival.dataset.charmPending).toBeUndefined();
    });
});

describe('Odyssey charms on the failure sheet, the results sheet, the map and its panel', () => {
    function element(tagName) {
        const listeners = new Map();
        return {
            tagName,
            children: [],
            className: '',
            dataset: {},
            textContent: '',
            innerHTML: '',
            hidden: false,
            style: {},
            remove: vi.fn(),
            matches: () => false,
            contains: () => false,
            addEventListener: vi.fn((type, listener) => { listeners.set(type, listener); }),
            appendChild(child) { this.children.push(child); return child; },
            dispatch(type, event = {}) { listeners.get(type)?.(event); },
        };
    }
    const all = (root) => [root, ...root.children.flatMap(all)];
    const text = (root) => all(root).map((node) => node.textContent).join(' ');
    beforeEach(() => {
        vi.stubGlobal('document', {
            addEventListener: vi.fn(), createElement: vi.fn(element), removeEventListener: vi.fn(), activeElement: null,
        });
    });
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('shows the charm the third fall left as a gift card, with its key and nothing to choose', () => {
        const modal = createFailureModal({
            attemptNumber: 3, reasonText: 'You topped out!', onChoose: vi.fn(), charmPity: 'long-breath',
        });
        const note = all(modal).find((node) => node.className === 'sb-ody-note sb-ody-charm-pity');
        expect(note.role).toBe('status');
        // The card wears the charm's tone; its live icon (the glyph until the first frame) is the art.
        expect(note.dataset.charm).toBe('long-breath');
        const [art, copy] = note.children;
        expect(art.className).toBe('sb-ody-gift__art');
        expect(art.ariaHidden).toBe('true');
        expect(all(art).find((node) => node.className === 'charm-sprite').dataset.charm).toBe('long-breath');
        expect(copy.children.slice(0, 2).map((node) => text(node).replace(/\s+/g, ' ').trim()))
            .toEqual(['After three falls here', 'Long Breath']);
        // "Press 3 for 30 more seconds on the time limit." with keys, "Tap it for…" on a touch screen.
        const [lead, prompt, rest] = copy.children[2].children;
        expect(lead.textContent).toBe('The road leaves you this charm. ');
        expect(prompt.children.map((node) => [node.className, node.textContent]))
            .toEqual([['sb-when-keys', 'Press '], ['sb-when-touch', 'Tap it']]);
        expect(rest.textContent).toBe(' for 30 more seconds on the time limit.');
        expect(all(copy).find((node) => node.tagName === 'kbd').textContent).toBe('3');
        // It sits beside the tip it helps with: in the tip's column of the sheet's facts.
        const coaching = all(modal).find((node) => node.children.includes(note));
        expect(coaching.className).toBe('sb-ody-outcome__tip');
        expect(all(modal).find((node) => node.children.includes(coaching)).className).toBe('sb-ody-outcome__facts');
        expect(all(modal).filter((node) => node.tagName === 'button').map((node) => node.textContent))
            .toEqual(['Retry', 'Back to Map']);
        expect(text(modal)).not.toMatch(/Not now|offers a charm/);
        const plain = createFailureModal({ attemptNumber: 1, reasonText: 'You topped out!', onChoose: vi.fn() });
        expect(all(plain).some((node) => node.className.includes('sb-ody-charm'))).toBe(false);
        const unknown = createFailureModal({
            attemptNumber: 3, reasonText: 'You topped out!', onChoose: vi.fn(), charmPity: 'keel',
        });
        expect(all(unknown).some((node) => node.className.includes('sb-ody-charm'))).toBe(false);
    });

    it('lists the charms a clear used on the results sheet as a fact, not a warning', () => {
        const build = (results) => createResultsModal({
            results,
            formatTime: (milliseconds) => `${milliseconds}ms`,
            levelConfig: getLevelById(1),
            levelId: 1,
            onClose: vi.fn(),
            totalStars: 3,
            includeLegacyResults: false,
        });
        const facts = (modal) => all(modal).filter((node) => node.className === 'sb-ody-fact')
            .map((fact) => fact.children.map((part) => part.textContent));
        const charmed = build({
            lines: 20, score: 4321, stars: 3, time: 90, charms: ['tide', 'bogus', 'hearth'],
        });
        expect(facts(charmed)).toContainEqual(['Charms used', 'Tide · Hearth']);
        expect(text(charmed)).not.toMatch(/unaided|one star/i);
        const plain = build({
            lines: 20, score: 4321, stars: 2, time: 90, charms: [],
        });
        expect(facts(plain).map(([label]) => label)).toEqual(['Score', 'Lines', 'Time']);
    });

    it('carries the header count and a read-only charm line in the board overlay, with no toggles', () => {
        vi.stubGlobal('document', { createElement: () => ({ innerHTML: '', querySelector: () => null }) });
        const { overlay } = createBoardInfoOverlay();
        expect(overlay.innerHTML).toContain('id="odyssey-header-charms"');
        // The set's charm (a line: nothing in the bag) and the words; no ◇ character.
        expect(overlay.innerHTML).toContain(`${csIcon('charm', 14)} No charms yet`);
        expect(overlay.innerHTML).not.toMatch(/[◆◇★☆]/u);
        expect(overlay.innerHTML).toContain('Clearing an orb leaves you a charm');
        expect(overlay.innerHTML).toContain('id="level-panel-charm-hint"');
        expect(overlay.innerHTML).not.toContain('level-panel-charm-list');
        expect(overlay.innerHTML).not.toMatch(/carry|gem/i);
    });

    it('writes the panel’s charm line for the charms held that help here, and hides it otherwise', () => {
        const PANEL_IDS = [
            'level-panel-kind', 'level-panel-number', 'level-panel-name', 'level-panel-chapter',
            'level-panel-description', 'level-panel-stars', 'level-panel-goal', 'level-panel-star-goals-label',
            'level-panel-star-goals', 'level-panel-rules-label', 'level-panel-rules', 'level-panel-tip',
            'level-panel-play-btn', 'level-panel-charm-hint',
        ];
        const createNode = (tagName = 'div') => ({
            tagName,
            textContent: '',
            className: '',
            hidden: false,
            disabled: false,
            children: [],
            dataset: {},
            attributes: {},
            setAttribute(name, value) { this.attributes[name] = String(value); },
            appendChild(child) { this.children.push(child); return child; },
            replaceChildren(...children) { this.children = children; },
        });
        const map = new Map(PANEL_IDS.map((id) => [id, createNode(id.endsWith('btn') ? 'button' : 'div')]));
        const doc = { getElementById: (id) => map.get(id) || null, createElement: (tagName) => createNode(tagName) };
        renderOdysseyLevelPanel({
            level: getLevelById(15), unlocked: true, chapterName: 'Surface World', charms: bag({ tide: 1, 'long-breath': 2 }),
        }, doc);
        const hint = map.get('level-panel-charm-hint');
        expect(hint.hidden).toBe(false);
        expect(hint.textContent).toBe('Charms that help here: Tide, Long Breath ×2.');
        // The goal is the authored goal: nothing eases it before the orb starts.
        expect(map.get('level-panel-goal').textContent).not.toContain('not');
        // Orb 1 has no time limit: the line says why the Long Breath held does nothing here.
        renderOdysseyLevelPanel({
            level: getLevelById(1), unlocked: true, charms: bag({ 'long-breath': 2 }),
        }, doc);
        expect(hint.hidden).toBe(false);
        expect(hint.textContent).toBe('Long Breath waits: this orb has no time limit.');
        renderOdysseyLevelPanel({ level: getLevelById(1), unlocked: true, charms: bag({}) }, doc);
        expect(hint.hidden).toBe(true);
        expect(hint.textContent).toBe('');
        renderOdysseyLevelPanel({ level: getLevelById(1), unlocked: true }, doc);
        expect(hint.hidden).toBe(true);
    });
});
