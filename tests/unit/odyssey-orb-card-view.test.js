/**
 * How the map's orb card is shown (src/ui/odyssey/odyssey-orb-card-view.js): compact, with its
 * Details open, or put away for the view. Presentation only: nothing here selects or starts an orb.
 */
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import {
    dismissOdysseyOrbCard, installOdysseyOrbCardView, isOdysseyOrbCardDismissed, isOdysseyOrbCardExpanded,
    prepareOdysseyOrbCardView, reopenOdysseyOrbCard, setOdysseyOrbCardDetails, toggleOdysseyOrbCardDetails,
} from '../../src/ui/odyssey/odyssey-orb-card-view.js';

function createCard({ reducedMotion = 'false' } = {}) {
    const classes = new Set();
    const part = (extra = {}) => ({
        hidden: false,
        scrollTop: 40,
        scrollHeight: 900,
        textContent: '',
        attributes: {},
        setAttribute(name, value) { this.attributes[name] = String(value); },
        focus: vi.fn(),
        blur: vi.fn(),
        animate: vi.fn(),
        contains: () => false,
        addEventListener: vi.fn(),
        ...extra,
    });
    const parts = {
        'level-panel-summary': part(),
        'level-panel-story': part({ hidden: true }),
        'level-panel-fold': part(),
        'level-panel-fold-label': part({ textContent: 'Details' }),
        'level-panel-close': part(),
        'level-panel-more': part({ open: false }),
    };
    const head = part();
    let top = 400;
    const panel = {
        inert: false,
        dataset: { levelId: '30', view: 'compact' },
        classList: {
            contains: (name) => classes.has(name),
            add: (name) => classes.add(name),
            remove: (name) => classes.delete(name),
        },
        contains: () => false,
        animate: vi.fn(),
        getBoundingClientRect: () => ({ top }),
        querySelector: (selector) => (selector === '.level-panel__head' ? head : parts[selector.replace(/^#/, '')] || null),
    };
    const doc = {
        activeElement: null,
        getElementById: (id) => {
            if (id === 'odyssey-level-panel') return panel;
            if (id === 'odyssey-map-header') return { dataset: { reducedMotion } };
            return parts[id] || null;
        },
    };
    return {
        panel, parts, head, doc, classes, setTop: (value) => { top = value; },
    };
}

describe('the orb card’s views', () => {
    beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: false })));
    afterEach(() => vi.unstubAllGlobals());

    it('opens Details in place of the summary, upward, and says what the button does next', () => {
        const {
            panel, parts, head, doc, setTop,
        } = createCard();
        // The card is docked at the foot: opening moves its top edge up, never its action.
        parts['level-panel-story'].animate = vi.fn();
        const grow = panel.getBoundingClientRect;
        panel.getBoundingClientRect = () => {
            const box = grow();
            if (panel.dataset.view === 'details') setTop(180);
            return panel.dataset.view === 'details' ? { top: 180 } : box;
        };
        expect(setOdysseyOrbCardDetails(true, { doc })).toBe(true);
        expect(isOdysseyOrbCardExpanded(doc)).toBe(true);
        expect(parts['level-panel-summary'].hidden).toBe(true);
        expect(parts['level-panel-story']).toMatchObject({ hidden: false, scrollTop: 0 });
        expect(parts['level-panel-fold'].attributes['aria-expanded']).toBe('true');
        expect(parts['level-panel-fold-label'].textContent).toBe('Less');
        // A short reveal over the height it gained (220 px), the head riding with the edge.
        expect(panel.animate).toHaveBeenCalledOnce();
        expect(panel.animate.mock.calls[0][0][0].clipPath).toBe('inset(220px 0 0 round 22px)');
        expect(panel.animate.mock.calls[0][1].duration).toBeLessThanOrEqual(260);
        expect(head.animate.mock.calls[0][0][0].transform).toBe('translateY(220px)');
        // Opening what is open changes nothing.
        expect(setOdysseyOrbCardDetails(true, { doc })).toBe(false);

        expect(toggleOdysseyOrbCardDetails(doc)).toBe(false);
        expect(parts['level-panel-summary'].hidden).toBe(false);
        expect(parts['level-panel-story'].hidden).toBe(true);
        expect(parts['level-panel-fold'].attributes['aria-expanded']).toBe('false');
        expect(parts['level-panel-fold-label'].textContent).toBe('Details');
        // Closing is immediate: only the opening is revealed.
        expect(panel.animate).toHaveBeenCalledOnce();
    });

    it('opens at once where motion is unwanted, by the game’s setting or the system’s', () => {
        const still = createCard({ reducedMotion: 'true' });
        setOdysseyOrbCardDetails(true, { doc: still.doc });
        expect(still.panel.dataset.view).toBe('details');
        expect(still.panel.animate).not.toHaveBeenCalled();

        vi.stubGlobal('matchMedia', () => ({ matches: true }));
        const system = createCard();
        setOdysseyOrbCardDetails(true, { doc: system.doc });
        expect(system.panel.animate).not.toHaveBeenCalled();
    });

    it('hands focus back to the Details button when the reading it was in goes away', () => {
        const { parts, doc } = createCard();
        setOdysseyOrbCardDetails(true, { doc, animate: false });
        const inside = {};
        doc.activeElement = inside;
        parts['level-panel-story'].contains = (node) => node === inside;
        setOdysseyOrbCardDetails(false, { doc });
        expect(parts['level-panel-fold'].focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
    });

    it('puts the card away with its orb still selected, and brings it back compact', () => {
        const { panel, doc } = createCard();
        setOdysseyOrbCardDetails(true, { doc, animate: false });
        const focused = { blur: vi.fn() };
        doc.activeElement = focused;
        panel.contains = (node) => node === focused;
        expect(dismissOdysseyOrbCard(doc)).toBe(true);
        expect(isOdysseyOrbCardDismissed(doc)).toBe(true);
        expect(panel.dataset).toMatchObject({ dismissed: '30', view: 'compact', levelId: '30' });
        expect(focused.blur).toHaveBeenCalledOnce();
        // Already away: nothing more to do.
        expect(dismissOdysseyOrbCard(doc)).toBe(false);
        expect(reopenOdysseyOrbCard(doc)).toBe(true);
        expect(isOdysseyOrbCardDismissed(doc)).toBe(false);
        expect(panel.dataset.view).toBe('compact');
        expect(reopenOdysseyOrbCard(doc)).toBe(false);
    });

    it('does nothing to a card that is not on screen', () => {
        const { panel, doc, classes } = createCard();
        classes.add('hidden');
        expect(dismissOdysseyOrbCard(doc)).toBe(false);
        expect(toggleOdysseyOrbCardDetails(doc)).toBe(false);
        expect(panel.dataset.view).toBe('compact');
        classes.delete('hidden');
        panel.inert = true; // in transit to another orb
        expect(toggleOdysseyOrbCardDetails(doc)).toBe(false);
        expect(panel.dataset.view).toBe('compact');
        const empty = { getElementById: () => null };
        expect(isOdysseyOrbCardExpanded(empty)).toBe(false);
        expect(isOdysseyOrbCardDismissed(empty)).toBe(false);
        expect(setOdysseyOrbCardDetails(true, { doc: empty })).toBe(false);
        expect(reopenOdysseyOrbCard(empty)).toBe(false);
    });

    it('keeps a Details choice from orb to orb, and starts a fresh selection compact and in view', () => {
        const { panel, doc, classes } = createCard();
        setOdysseyOrbCardDetails(true, { doc, animate: false });
        // Stepping to the next orb: the card never left, so the choice holds.
        prepareOdysseyOrbCardView(panel, 31, doc);
        expect(panel.dataset.view).toBe('details');
        // Put away for orb 30: a refresh of the same orb leaves it away, another orb brings it back.
        dismissOdysseyOrbCard(doc);
        prepareOdysseyOrbCardView(panel, 30, doc);
        expect(isOdysseyOrbCardDismissed(doc)).toBe(true);
        prepareOdysseyOrbCardView(panel, 31, doc);
        expect(isOdysseyOrbCardDismissed(doc)).toBe(false);
        // The mode had hidden the card (nothing selected, an orb played): compact again, in view.
        setOdysseyOrbCardDetails(true, { doc, animate: false });
        panel.dataset.dismissed = '31';
        classes.add('hidden');
        prepareOdysseyOrbCardView(panel, 31, doc);
        expect(panel.dataset.view).toBe('compact');
        expect(isOdysseyOrbCardDismissed(doc)).toBe(false);
        expect(() => prepareOdysseyOrbCardView(null, 1, doc)).not.toThrow();
    });

    it('wires Details, the close button and the optional reading', () => {
        const { panel, parts, doc } = createCard();
        const overlay = { querySelector: (selector) => parts[selector.replace(/^#/, '')] || null };
        installOdysseyOrbCardView(overlay, doc);
        const handler = (id, type) => parts[id].addEventListener.mock.calls.find(([name]) => name === type)[1];
        handler('level-panel-fold', 'click')();
        expect(panel.dataset.view).toBe('details');
        // The disclosure opened at the foot of the reading comes into view.
        parts['level-panel-more'].open = true;
        handler('level-panel-more', 'toggle')();
        expect(parts['level-panel-story'].scrollTop).toBe(900);
        handler('level-panel-close', 'click')();
        expect(panel.dataset).toMatchObject({ dismissed: '30', view: 'compact' });
        // A shell with none of these (a test double) installs nothing and does not throw.
        expect(() => installOdysseyOrbCardView({ querySelector: () => null }, doc)).not.toThrow();
    });
});
