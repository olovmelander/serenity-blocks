/**
 * The skyline drawn into Records' tab bar (src/ui/records/skyline-view.js): each lot's cells
 * as decoration, its value and unit as text, its name for a screen reader.
 */
import { describe, expect, it } from 'vitest';
import { paintSkyline, skylineCellsHtml } from '../../src/ui/records/skyline-view.js';
import { buildSkyline } from '../../src/ui/records/skyline-model.js';

function part() {
    const classes = new Set();
    return {
        innerHTML: '',
        textContent: '',
        classList: {
            toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
            contains: (name) => classes.has(name),
        },
    };
}

function lotButton(mode) {
    const parts = { '.sk__cells': part(), '.sk__value': part(), '.sk__unit': part() };
    const attributes = {};
    const properties = {};
    return {
        mode,
        parts,
        attributes,
        properties,
        ...part(),
        setAttribute: (name, value) => { attributes[name] = value; },
        style: { setProperty: (name, value) => { properties[name] = value; } },
        querySelector: (selector) => parts[selector] || null,
    };
}

function tabList(modes) {
    const tabs = Object.fromEntries(modes.map((mode) => [mode, lotButton(mode)]));
    return {
        dataset: {},
        tabs,
        querySelector: (selector) => tabs[selector.match(/data-mode="([\w-]+)"/)?.[1]] || null,
    };
}

describe('the skyline\'s cells', () => {
    it('draws each column from the floor up, and numbers the columns along the whole skyline', () => {
        const html = skylineCellsHtml({ columns: [['on', 'best'], ['last'], ['off']] }, 2);
        expect(html).toBe(
            '<span class="sk__col" style="--i:24"><i class="is-on"></i><i class="is-best"></i></span>'
            + '<span class="sk__col" style="--i:25"><i class="is-last"></i></span>'
            + '<span class="sk__col" style="--i:26"><i class="is-off"></i></span>',
        );
    });

    it('draws a state it does not know as a plot, never as markup', () => {
        const html = skylineCellsHtml({ columns: [['"><img src=x onerror=alert(1)>', 'on']] });
        expect(html).toBe('<span class="sk__col" style="--i:0"><i class="is-off"></i><i class="is-on"></i></span>');
    });
});

describe('painting the skyline', () => {
    const skyline = buildSkyline({
        single: {
            games: [
                { score: 18420, level: 11, timestamp: 2 },
                { score: '<img src=x onerror=alert(1)>', level: 3, timestamp: 3 },
            ],
        },
        odyssey: { chapters: [{ levels: [1, 2] }, { levels: [3] }], completed: [1], next: 2 },
    }, { formatNumber: (value) => `${value}` });

    it('fills each lot with its cells, value, unit and accessible name', () => {
        const list = tabList(['single', 'infinity', 'stillfall', 'odyssey', 'sukha', 'versus']);
        paintSkyline(list, skyline);
        expect(list.dataset.rows).toBe('12');
        const { single, odyssey, versus } = list.tabs;
        expect(single.attributes['aria-label']).toBe('Single Player: best score 18420');
        expect(single.parts['.sk__value'].textContent).toBe('18420');
        expect(single.parts['.sk__unit'].textContent).toBe('best score');
        expect(single.parts['.sk__cells'].innerHTML.match(/sk__col/g)).toHaveLength(2);
        expect(single.parts['.sk__cells'].innerHTML.match(/is-best/g)).toHaveLength(11);
        expect(single.parts['.sk__cells'].innerHTML.match(/is-last/g)).toHaveLength(3);
        expect(single.classList.contains('sk__lot--spaced')).toBe(false);
        // Odyssey's columns stand apart; the fourth lot's columns start at 3 x 12.
        expect(odyssey.classList.contains('sk__lot--spaced')).toBe(true);
        expect(odyssey.properties['--sk-cols']).toBe('2');
        expect(odyssey.parts['.sk__cells'].innerHTML).toContain('style="--i:36"');
        expect(odyssey.parts['.sk__cells'].innerHTML).toContain('style="--i:37"');
        expect(odyssey.parts['.sk__value'].textContent).toBe('1 / 3');
        // An empty lot keeps its plots, a dash and "not yet".
        expect(versus.attributes['aria-label']).toBe('Versus: no matches yet');
        expect(versus.parts['.sk__value'].textContent).toBe('—');
        expect(versus.parts['.sk__unit'].textContent).toBe('not yet');
        expect(versus.parts['.sk__cells'].innerHTML.match(/is-off/g)).toHaveLength(12);
        // Nothing hostile reaches the markup: values are written as text.
        Object.values(list.tabs).forEach((tab) => {
            expect(tab.parts['.sk__cells'].innerHTML).not.toMatch(/img|onerror/);
        });
    });

    it('stands five rows for a new player, and gives a long value the smaller numerals', () => {
        const list = tabList(['single']);
        paintSkyline(list, buildSkyline({}));
        expect(list.dataset.rows).toBe('5');
        expect(list.tabs.single.parts['.sk__value'].classList.contains('sk__value--long')).toBe(false);
        paintSkyline(list, buildSkyline(
            { single: { games: [{ score: 1234567, level: 30, timestamp: 1 }] } },
            { formatNumber: () => '1 234 567' },
        ));
        expect(list.dataset.rows).toBe('12');
        expect(list.tabs.single.parts['.sk__value'].classList.contains('sk__value--long')).toBe(true);
    });

    it('skips a tab bar that is not there, and a lot the bar does not have', () => {
        expect(() => paintSkyline(null, skyline)).not.toThrow();
        expect(() => paintSkyline({ dataset: {} }, skyline)).not.toThrow();
        expect(() => paintSkyline(tabList(['single']), skyline)).not.toThrow();
    });
});
