import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    ODYSSEY_CHARM_GUIDE_ID, ODYSSEY_CHARM_GUIDE_RULES, createOdysseyCharmGuide, createOdysseyCharmGuideSheet,
    describeOdysseyCharmGuide,
} from '../../src/ui/odyssey/odyssey-charm-guide.js';
import { renderOdysseyCharmHeader } from '../../src/ui/odyssey/odyssey-charm-copy.js';
import { getOpenSheet } from '../../src/ui/sheet-input.js';
import { odysseyCharmBagEntries } from '../../src/core/odyssey/odyssey-charm-bag.js';

describe('Odyssey charm guide: what it says', () => {
    it('names all four charms in key order, the ones held with their count and the rest as missing', () => {
        const guide = describeOdysseyCharmGuide({ counts: { tide: 2, hearth: 1 } });
        expect(guide.charms.map((charm) => [charm.name, charm.key, charm.held, charm.status])).toEqual([
            ['Tide', '1', true, '2 of 3'],
            ['Still Air', '2', false, 'None in your bag'],
            ['Long Breath', '3', false, 'None in your bag'],
            ['Hearth', '4', true, '1 of 3'],
        ]);
        expect(guide.charms[0].rule).toBe('Clears the bottom 4 rows. Once an attempt.');
        expect(guide.charms[2].when).toBe('Only on orbs with a time limit.');
        expect(guide.charms[2].rule).toBe('Adds 30 seconds to the orb\'s time limit, not to its star times.');
        guide.charms.forEach((charm) => expect(charm.when).not.toBe(''));
        expect(guide.total).toBe(3);
        expect(guide.capacity).toBe(12);
    });

    it('opens on the first charm in the bag, or on Tide while the bag is empty', () => {
        expect(describeOdysseyCharmGuide({ counts: { 'long-breath': 1, hearth: 2 } }).selected).toBe('long-breath');
        expect(describeOdysseyCharmGuide().selected).toBe('tide');
    });

    it('caps counts at three, drops unknown charms and garbage, and counts the bag in its lede', () => {
        const guide = describeOdysseyCharmGuide({
            counts: {
                tide: 9, 'still-air': -2, 'long-breath': 'x', bogus: 3,
            },
            stats: { found: 7, used: 2 },
        });
        expect(guide.charms.map((charm) => charm.count)).toEqual([3, 0, 0, 0]);
        expect(guide.lede).toBe('You carry 3 charms. Found 7 this journey, used 2.');
        expect(describeOdysseyCharmGuide({ counts: { hearth: 1 } }).lede).toBe('You carry 1 charm.');
    });

    it('says how to find a first charm while the bag is empty, or the tally once some were found', () => {
        expect(describeOdysseyCharmGuide().lede).toBe('Your bag is empty. Clearing an orb leaves you a charm.');
        expect(describeOdysseyCharmGuide({ counts: {}, stats: { found: 3, used: 3 } }).lede)
            .toBe('Your bag is empty. Found 3 this journey, used 3.');
    });

    it('explains finding, using, the cap, the road’s mercy and the stars in plain words', () => {
        const rules = ODYSSEY_CHARM_GUIDE_RULES.join(' ');
        expect(rules).toMatch(/three-star clear leaves two/);
        expect(rules).toMatch(/once an attempt/);
        expect(rules).toMatch(/hold three of each/);
        expect(rules).toMatch(/After three falls in a row/);
        expect(rules).toMatch(/never costs stars/);
        expect(rules).not.toMatch(/carry|draft|slot|gem/i);
        expect(describeOdysseyCharmGuide().steps.map((step) => step.title))
            .toEqual(['Find', 'Use', 'Keep', 'Mercy', 'Stars']);
        expect(describeOdysseyCharmGuide().steps.map((step) => step.line)).toEqual([...ODYSSEY_CHARM_GUIDE_RULES]);
    });
});

// ---- A light DOM: elements with children, attributes, datasets and listeners ----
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
            const event = { target: this, preventDefault: vi.fn(), ...detail };
            listeners.get(type)?.forEach((listener) => listener(event));
            return event;
        },
    };
}
function createElement(tagName) {
    return eventTarget({
        tagName,
        children: [],
        attributes: {},
        dataset: {},
        textContent: '',
        className: '',
        isConnected: true,
        appendChild(child) { this.children.push(child); return child; },
        setAttribute(name, value) { this.attributes[name] = String(value); },
        remove() { this.isConnected = false; },
    });
}
const nodes = (element) => [element, ...element.children.flatMap(nodes)];
const byClass = (root, className) => nodes(root).filter((node) => node.className === className);
const textOf = (element) => nodes(element).map((node) => node.textContent).join(' ');
const backOf = (root) => nodes(root).find((node) => node.attributes?.['data-charm-guide-action'] === 'close');
const tabsOf = (root) => nodes(root).filter((node) => node.attributes?.role === 'tab');
const selectedOf = (root) => tabsOf(root).filter((tab) => tab.attributes['aria-selected'] === 'true')
    .map((tab) => tab.dataset.charm);
const cardTitleOf = (root) => byClass(root, 'sb-ody-charm-card__title')[0].textContent;
const shownHeroOf = (root) => byClass(root, 'sb-ody-charm-card__icon').filter((slot) => !slot.hidden)
    .map((slot) => slot.dataset.charm);
const onTab = { closest: (selector) => (selector === '[role="tab"]' ? {} : null) };

describe('Odyssey charm guide: the sheet', () => {
    let body;
    beforeEach(() => {
        body = createElement('body');
        vi.stubGlobal('document', eventTarget({
            createElement, body, getElementById: () => null, hidden: false, hasFocus: () => true,
        }));
        vi.stubGlobal('window', eventTarget({ dispatchEvent: vi.fn() }));
    });
    afterEach(() => vi.unstubAllGlobals());

    it('lists every charm, held or not, with how charms work and a way back to the map', () => {
        const modal = createOdysseyCharmGuideSheet({ counts: { 'long-breath': 3 } });
        expect(modal.id).toBe(ODYSSEY_CHARM_GUIDE_ID);
        expect(modal.ariaLabel).toBe('Charms');
        const rows = byClass(modal, 'sb-ody-charm-guide__charm');
        expect(rows.map((row) => [row.dataset.charm, row.dataset.held])).toEqual([
            ['tide', 'false'], ['still-air', 'false'], ['long-breath', 'true'], ['hearth', 'false'],
        ]);
        expect(byClass(rows[2], 'is-held')).toHaveLength(3);
        expect(textOf(rows[2])).toContain('3 of 3');
        expect(textOf(rows[0])).toContain('None in your bag');
        expect(textOf(modal)).toContain('How charms work');
        const back = backOf(modal);
        expect(back.textContent).toBe('Back to the map');
        expect(back.type).toBe('button');
    });

    it('shows one charm at a time on the card, the bag’s first, and lends the page its light', () => {
        const modal = createOdysseyCharmGuideSheet({ counts: { 'still-air': 2 } });
        expect(selectedOf(modal)).toEqual(['still-air']);
        expect(modal.dataset.charm).toBe('still-air');
        expect(cardTitleOf(modal)).toBe('Still Air');
        expect(shownHeroOf(modal)).toEqual(['still-air']);
        const card = byClass(modal, 'sb-ody-charm-card')[0];
        expect(card.dataset.held).toBe('true');
        expect(textOf(card)).toContain('In your bag');
        expect(textOf(card)).toContain('2 of 3');
        expect(textOf(card)).toContain('Slows the fall for 20 seconds.');
        expect(textOf(card)).toContain('Best when the pace outruns you.');
        tabsOf(modal).forEach((tab) => expect(tab.attributes['aria-controls']).toBe('odyssey-charm-guide-stage'));

        // Focus is the selection: a tab the D-pad or Tab lands on shows its charm.
        tabsOf(modal)[3].dispatch('focus');
        expect(selectedOf(modal)).toEqual(['hearth']);
        expect(modal.dataset.charm).toBe('hearth');
        expect(cardTitleOf(modal)).toBe('Hearth');
        expect(shownHeroOf(modal)).toEqual(['hearth']);
        expect(card.dataset.held).toBe('false');
        expect(textOf(card)).toContain('Not in your bag yet');
        expect(textOf(card)).toContain('0 of 3');
        tabsOf(modal)[0].dispatch('click');
        expect(cardTitleOf(modal)).toBe('Tide');
    });

    it('walks the rail with the arrows round its ends, Home and End, 1 to 4 and the pad’s shoulders', () => {
        const modal = createOdysseyCharmGuideSheet({ selected: 'hearth' });
        expect(selectedOf(modal)).toEqual(['hearth']);
        const down = modal.dispatch('keydown', { key: 'ArrowDown', target: onTab });
        expect(down.preventDefault).toHaveBeenCalled();
        expect(selectedOf(modal)).toEqual(['tide']);
        modal.dispatch('keydown', { key: 'ArrowUp', target: onTab });
        expect(selectedOf(modal)).toEqual(['hearth']);
        modal.dispatch('keydown', { key: 'Home', target: onTab });
        expect(selectedOf(modal)).toEqual(['tide']);
        modal.dispatch('keydown', { key: 'End', target: onTab });
        expect(selectedOf(modal)).toEqual(['hearth']);
        // Arrows elsewhere (the way back) are left alone; the digits work anywhere on the page.
        const away = modal.dispatch('keydown', { key: 'ArrowDown', target: { closest: () => null } });
        expect(away.preventDefault).not.toHaveBeenCalled();
        expect(selectedOf(modal)).toEqual(['hearth']);
        modal.dispatch('keydown', { key: '3', target: { closest: () => null } });
        expect(selectedOf(modal)).toEqual(['long-breath']);
        modal.dispatch('keydown', { key: '2', ctrlKey: true, target: onTab });
        expect(selectedOf(modal)).toEqual(['long-breath']);
        modal.stepCharm(1);
        expect(selectedOf(modal)).toEqual(['hearth']);
        modal.stepCharm(-1);
        modal.stepCharm(-1);
        expect(selectedOf(modal)).toEqual(['still-air']);
    });

    it('closes from its button or a click on the scrim, never from a click inside the sheet', () => {
        const onClose = vi.fn();
        const modal = createOdysseyCharmGuideSheet({ onClose });
        modal.dispatch('click', { target: modal.children[0] });
        expect(onClose).not.toHaveBeenCalled();
        modal.dispatch('click', { target: modal });
        expect(onClose).toHaveBeenCalledOnce();
        backOf(modal).dispatch('click');
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('opens over the map with the bag as it stands, and only while the map is the thing on screen', () => {
        const mode = {
            isActive: true,
            isInBoardView: true,
            odysseyState: {
                getCharmCounts: () => ({ tide: 1 }),
                getCharmStats: () => ({ found: 1, used: 0 }),
            },
            _isOdysseyNavigatorOpen: () => false,
        };
        const guide = createOdysseyCharmGuide(mode);
        expect(guide.isOpen()).toBe(false);
        expect(guide.open()).toBe(true);
        expect(body.children).toHaveLength(1);
        const [modal] = body.children;
        expect(textOf(modal)).toContain('You carry 1 charm. Found 1 this journey, used 0.');
        expect(window.dispatchEvent).toHaveBeenCalledOnce();
        expect(window.dispatchEvent.mock.calls[0][0].type).toBe('modalShown');
        expect(window.dispatchEvent.mock.calls[0][0].detail).toEqual({ modalName: 'odysseyCharms' });
        expect(guide.open()).toBe(true);
        expect(body.children).toHaveLength(1);

        backOf(modal).dispatch('click');
        expect(modal.isConnected).toBe(false);
        expect(guide.isOpen()).toBe(false);
        expect(window.dispatchEvent.mock.calls[1][0].type).toBe('modalHidden');
        expect(guide.close()).toBe(false);

        mode._isOdysseyNavigatorOpen = () => true;
        expect(guide.open()).toBe(false);
        mode._isOdysseyNavigatorOpen = () => false;
        mode.isEnteringLevel = true;
        expect(guide.open()).toBe(false);
        expect(body.children).toHaveLength(1);
    });

    it('is a sheet the keyboard and pad know: Escape and B find its way back', () => {
        const element = {
            isConnected: true,
            inert: false,
            checkVisibility: () => true,
            querySelector: vi.fn(),
        };
        const doc = { getElementById: (id) => (id === ODYSSEY_CHARM_GUIDE_ID ? element : null) };
        const open = getOpenSheet(doc);
        expect(open.name).toBe('odysseyCharms');
        expect(open.sheet.odyssey).toBe(true);
        expect(open.sheet.backSelector).toBe('[data-charm-guide-action="close"]');
    });
});

describe('Odyssey map header: the charm chip says the bag in words', () => {
    it('names each charm held, or none yet, for screen readers', () => {
        const attributes = {};
        const node = {
            title: '', textContent: '', setAttribute: (name, value) => { attributes[name] = value; },
        };
        const entries = odysseyCharmBagEntries({
            bag: {
                tide: 2, 'still-air': 0, 'long-breath': 0, hearth: 1,
            },
        });
        vi.stubGlobal('document', undefined);
        renderOdysseyCharmHeader(entries, node);
        expect(attributes['aria-label']).toBe('Charms: 2 Tide, 1 Hearth');
        renderOdysseyCharmHeader([], node);
        expect(attributes['aria-label']).toBe('Charms: none yet');
        vi.unstubAllGlobals();
    });
});
