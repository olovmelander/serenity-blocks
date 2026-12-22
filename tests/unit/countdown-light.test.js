/**
 * The countdown's light (src/ui/countdown-light.js), shared by local versus' cover and the online
 * match countdown: one spectrum, one ring colour, per count.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    COUNTDOWN_HUES, countdownCells, countdownGlow, countdownHueKey, countdownMeterStart, drawCountdownMeter,
    paintCountdown,
} from '../../src/ui/countdown-light.js';

function fakeElement() {
    const props = {};
    return { props, style: { setProperty: (k, v) => { props[k] = v; } } };
}

/** Just enough DOM for the meter: elements with children, data, attributes and custom properties. */
function domElement(doc, tag = 'div') {
    const props = {};
    const attributes = {};
    const el = {
        tagName: tag.toUpperCase(),
        ownerDocument: doc,
        children: [],
        className: '',
        dataset: {},
        textContent: '',
        props,
        attributes,
        style: { setProperty: (k, v) => { props[k] = v; } },
        setAttribute: (k, v) => { attributes[k] = String(v); },
        appendChild(child) { el.children.push(child); return child; },
        replaceChildren(...nodes) { el.children = nodes; },
    };
    return el;
}
function fakeDocument() {
    const doc = { createElement: (tag) => domElement(doc, tag) };
    return doc;
}
const states = (cells) => cells.map((c) => `${c.label}:${c.state}`).join(' ');

describe('the countdown light', () => {
    it('walks the spectrum down the count and lands on coral for GO', () => {
        expect([5, 4, 3, 2, 1, 0, 'GO'].map(countdownHueKey))
            .toEqual(['high', 'high', 'high', 'two', 'one', 'one', 'go']);
        expect(countdownHueKey('ROUND OVER')).toBe('gold');
        expect(COUNTDOWN_HUES.high.color).toBe('#b8a4ff');
        expect(COUNTDOWN_HUES.two.color).toBe('#9ee8ed');
        expect(COUNTDOWN_HUES.one.color).toBe('#c5f1cf');
        expect(COUNTDOWN_HUES.go.color).toBe('#ffac88');
    });

    it('paints a count: its colour, glow, ring colour and size', () => {
        const el = fakeElement();
        expect(paintCountdown(el, 2)).toBe('two');
        expect(el.style.color).toBe('#9ee8ed');
        expect(el.style.textShadow).toBe(countdownGlow('158, 232, 237'));
        expect(el.props['--cd-rgb']).toBe('158, 232, 237');
        expect(el.style.fontSize).toBe('clamp(108px, 14vw, 156px)');
        paintCountdown(el, 'GO');
        expect(el.props['--cd-rgb']).toBe('255, 172, 136');
        expect(el.style.fontSize).toBe('clamp(88px, 11vw, 128px)');
        paintCountdown(el, 'ROUND OVER');
        expect(el.style.color).toBe('#f3d28d');
        expect(el.style.fontSize).toBe('clamp(44px, 6.4vw, 80px)');
    });

    it('draws the count as a meter: one cell per number and GO, the current one locking in', () => {
        expect(states(countdownCells(5, 5))).toBe('5:current 4:next 3:next 2:next 1:next GO:next');
        expect(states(countdownCells(5, 3))).toBe('5:past 4:past 3:current 2:next 1:next GO:next');
        expect(states(countdownCells(5, 1))).toBe('5:past 4:past 3:past 2:past 1:current GO:next');
        // The online count's 0 (a frame before GO): every number past, GO still to come.
        expect(states(countdownCells(5, 0))).toBe('5:past 4:past 3:past 2:past 1:past GO:next');
        expect(states(countdownCells(5, 'GO'))).toBe('5:past 4:past 3:past 2:past 1:past GO:current');
        // A round restart counts 3 2 1 GO; four cells.
        expect(states(countdownCells(3, 2))).toBe('3:past 2:current 1:next GO:next');
        expect(countdownCells(4, 4)).toHaveLength(5);
        // Each number keeps its spectrum hue; GO is coral.
        expect(countdownCells(5, 5).map((c) => c.hue)).toEqual(['high', 'high', 'high', 'two', 'one', 'go']);
    });

    it("reads the meter's length from the real count, starting a new one when the count restarts", () => {
        let drawn = { from: null, last: null };
        const seen = [];
        for (const value of [5, 4, 3, 2, 1, 0, 'GO', 3, 2, 1, 'GO']) {
            const from = countdownMeterStart(drawn, value);
            seen.push(from);
            drawn = { from, last: value };
        }
        expect(seen).toEqual([5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3]);
        // A count cancelled midway and started again from the top, or from the same number.
        expect(countdownMeterStart({ from: 5, last: 3 }, 5)).toBe(5);
        expect(countdownMeterStart({ from: 5, last: 3 }, 3)).toBe(3);
        expect(countdownMeterStart({ from: null, last: null }, 'GO')).toBe(0);
    });

    it('keeps the count for screen readers and hides the cells from them', () => {
        const doc = fakeDocument();
        const host = domElement(doc);
        drawCountdownMeter(host, 3, 5);
        const [spoken, meter] = host.children;
        expect(spoken.className).toBe('sb-sr-only');
        expect(spoken.textContent).toBe('3');
        expect(meter.className).toBe('sb-count-meter');
        expect(meter.attributes['aria-hidden']).toBe('true');
        expect(meter.props['--cd-n']).toBe('6');
        expect(meter.children.map((c) => c.dataset.state)).toEqual(['past', 'past', 'current', 'next', 'next', 'next']);
        // Only the lit cell carries its numeral, in its hue.
        expect(meter.children.map((c) => c.textContent)).toEqual(['', '', '3', '', '', '']);
        expect(meter.children[2].props['--cd-rgb']).toBe(COUNTDOWN_HUES.high.rgb);
        expect(meter.children[5].className).toBe('sb-count-cell sb-count-cell--go');
        expect(host.dataset.meter).toBe('6');
        // A host without a DOM is left alone.
        const bare = fakeElement();
        expect(() => drawCountdownMeter(bare, 3, 5)).not.toThrow();
    });

    it('paints the online count as its meter, and the gold line before it as a line', () => {
        const doc = fakeDocument();
        const el = domElement(doc);
        expect(paintCountdown(el, 'ROUND OVER')).toBe('gold');
        expect(el.dataset.meter).toBeUndefined();
        expect(el.children).toHaveLength(0);
        for (const [value, current] of [[3, '3'], [2, '2'], [1, '1'], ['GO', 'GO']]) {
            paintCountdown(el, value);
            const cells = el.children[1].children;
            expect(cells).toHaveLength(4);
            expect(cells.find((c) => c.dataset.state === 'current').textContent).toBe(current);
            expect(el.children[0].textContent).toBe(current);
        }
        expect(el.children[1].children.at(-1).props['--cd-rgb']).toBe(COUNTDOWN_HUES.go.rgb);
        // The match start's count: five numbers and GO.
        paintCountdown(el, 5);
        expect(el.children[1].children).toHaveLength(6);
        paintCountdown(el, 'ROUND OVER');
        expect(el.dataset.meter).toBeUndefined();
    });

    it('locks each cell in on the compositor, and only in one step', () => {
        const css = readFileSync(path.resolve(__dirname, '../../public/styles/keystone-overlays.css'), 'utf8');
        const at = css.indexOf('@keyframes sb-count-lock');
        const lock = css.slice(at, css.indexOf('\n}', at));
        expect(lock).toContain('scale: 0.86;');
        expect(lock).not.toMatch(/(?<![-\w])(background|color|box-shadow|filter|width|height)\s*:/);
        const current = css.slice(css.indexOf(".sb-count-cell[data-state='current'] {"));
        expect(current).toContain('animation: sb-count-lock var(--sb-dur-2) var(--sb-ease-lock) both;');
        expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n {4}\.sb-count-cell\[data-state='current'\] \{\n {8}animation: none;/);
        expect(css).not.toMatch(/sb-count-lock[^;]*infinite/);
    });

    it('fills the counted cells in their hue, leaves the cells to come as outlines, and reads at a distance', () => {
        const css = readFileSync(path.resolve(__dirname, '../../public/styles/keystone-overlays.css'), 'utf8');
        const rule = (selector) => css.slice(css.indexOf(selector), css.indexOf('\n}', css.indexOf(selector)));
        const past = rule(".sb-count-cell[data-state='past'] {");
        expect(past).toContain('background: rgb(var(--cd-rgb));');
        expect(past).toContain('transform: scaleY(.16);');
        const cell = rule('\n.sb-count-cell {');
        expect(cell).toContain('transform-origin: center bottom;');
        expect(cell).toContain('border: 1px solid rgba(var(--sb-cream-rgb), 0.24);');
        const current = rule(".sb-count-cell[data-state='current'] {");
        expect(current).toContain('background: var(--sb-paper);');
        expect(current).toContain('color: var(--sb-ink);');
        // At 720p the digit is 64px tall. Keep room to see the wells behind the count.
        expect(rule('\n.sb-count-meter {')).toContain('14vh), 132px)');
        expect(cell).toContain('font: 580 calc(var(--cd-cell) * 0.64) / 1 var(--sb-font-title);');
    });
});
