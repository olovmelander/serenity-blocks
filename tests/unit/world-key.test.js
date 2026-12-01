/**
 * The world key (src/ui/keystone/world-key.js, world-key-root.js): the solo HUD's hairlines and
 * labels borrow each world's baked palette, never under their contrast floors and never near coral.
 * docs/MENU_UI_OVERHAUL_2026-10.md §11.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { ODYSSEY_THEME_PASSAGE_PALETTES } from '../../src/core/odyssey/theme-passage-palettes.js';
import {
    CORAL_BAND, WORLD_KEY_CONTRAST, WORLD_KEY_INK, WORLD_KEY_PLATES, contrastRatio, effectivePlate, fitWorldColour,
    hexToRgb, inCoralBand, mixRgb, rgbToOklch, worldKeyFor,
} from '../../src/ui/keystone/world-key.js';
import { WORLD_KEY_PROPERTIES, applyWorldKey, installWorldKey } from '../../src/ui/keystone/world-key-root.js';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';

const ROWS = Object.entries(ODYSSEY_THEME_PASSAGE_PALETTES);
const rgbOf = (hex) => hexToRgb(hex);
/** Every plate the key and label are drawn on, over the world's light. */
const platesOver = (light) => WORLD_KEY_PLATES.map(([r, g, b, a]) => mixRgb(rgbOf(light), [r, g, b], a));

function fakeRoot() {
    const props = new Map();
    return {
        props,
        dataset: {},
        style: {
            setProperty: vi.fn((name, value) => props.set(name, value)),
            removeProperty: vi.fn((name) => props.delete(name)),
        },
    };
}

describe('the world key', () => {
    it('has a key and a label for every baked world, in the shape the CSS reads', () => {
        expect(ROWS.length).toBeGreaterThanOrEqual(60);
        for (const [id] of ROWS) {
            const key = worldKeyFor(id);
            expect(key, id).not.toBeNull();
            expect(key.key, id).toMatch(/^#[0-9a-f]{6}$/);
            expect(key.label, id).toMatch(/^#[0-9a-f]{6}$/);
            expect(key.keyRgb, id).toBe(rgbOf(key.key).join(', '));
            expect(key.labelRgb, id).toBe(rgbOf(key.label).join(', '));
        }
    });

    it('holds the key to 3:1, and the label in its band (4.5:1 to 5.6:1), over every world', () => {
        expect(WORLD_KEY_CONTRAST).toEqual({ key: 3, label: 4.5, labelMax: 5.6 });
        for (const [id, [light]] of ROWS) {
            const { key, label } = worldKeyFor(id);
            for (const plate of platesOver(light)) {
                expect(contrastRatio(rgbOf(key), plate), `${id} key ${key}`).toBeGreaterThanOrEqual(3);
                expect(contrastRatio(rgbOf(label), plate), `${id} label ${label}`).toBeGreaterThanOrEqual(4.5);
            }
            // The ceiling, on the plate the floor is met on: a label stays a label.
            expect(contrastRatio(rgbOf(label), effectivePlate(rgbOf(light))), `${id} label ${label}`)
                .toBeLessThanOrEqual(5.6);
            // On the ledger itself (its ink over the world's light) it is no brighter than about 7:1;
            // today's labels, cream at 50 %, give 4.5 to 4.8:1 there and the numbers about 16:1.
            const ledger = mixRgb(rgbOf(light), [25, 21, 56], 0.92);
            expect(contrastRatio(rgbOf(label), ledger), `${id} label on the ledger`).toBeLessThan(7);
            // The effective plate is the lightest of them.
            const lightest = Math.max(...platesOver(light).map((p) => contrastRatio(p, [0, 0, 0])));
            expect(contrastRatio(effectivePlate(rgbOf(light)), [0, 0, 0])).toBeCloseTo(lightest, 6);
        }
    });

    it('never lands in coral\'s band, and turns the warm worlds toward gold', () => {
        // The band holds coral, the reds, salmons and oranges, and keeps gold, amber, the crimsons,
        // the pinks and the greys out.
        ['#ffac88', '#ff0000', '#fa8072', '#ff7f50', '#c9692a'].forEach((hex) => expect(inCoralBand(rgbOf(hex)), hex).toBe(true));
        ['#f3d28d', '#ffa500', '#d81b60', '#f5aed0', '#a3a3a3', '#b8a4ff'].forEach((hex) => expect(inCoralBand(rgbOf(hex)), hex).toBe(false));
        expect(CORAL_BAND).toEqual({ from: 20, to: 70, minChroma: 0.05 });
        for (const [id] of ROWS) {
            const { key, label } = worldKeyFor(id);
            expect(inCoralBand(rgbOf(key)), `${id} key ${key}`).toBe(false);
            expect(inCoralBand(rgbOf(label)), `${id} label ${label}`).toBe(false);
        }
        // The warm worlds: each colour of theirs that sat in the band now sits on its gold side.
        for (const id of ['cinder-drift', 'pyrestorm', 'sunset', 'blood-moon', 'void-ember', 'solar-eclipse']) {
            const [light, , second] = ODYSSEY_THEME_PASSAGE_PALETTES[id];
            const plate = effectivePlate(rgbOf(light));
            [[second, WORLD_KEY_CONTRAST.key], [light, WORLD_KEY_CONTRAST.label]].forEach(([hex, floor]) => {
                const fitted = fitWorldColour(hex, plate, floor);
                if (!fitted.shifted) return;
                const [, chroma, hue] = rgbToOklch(fitted.rgb);
                expect(hue, `${id} ${hex}`).toBeGreaterThan(CORAL_BAND.to);
                expect(hue, `${id} ${hex}`).toBeLessThan(85); // not past gold itself
                expect(chroma, `${id} ${hex}`).toBeLessThanOrEqual(rgbToOklch(rgbOf('#f3d28d'))[1] + 0.005);
            });
        }
        expect(fitWorldColour('#c9692a', effectivePlate(rgbOf('#f78934')), 3).shifted).toBe(true); // Cinder Drift's ember
    });

    it("darkens a near-white light toward the plate's ink, only as far as the ceiling asks", () => {
        for (const id of ['forest', 'nimbus-veil', 'spring', 'summer']) {
            const [light] = ODYSSEY_THEME_PASSAGE_PALETTES[id];
            const plate = effectivePlate(rgbOf(light));
            const fitted = fitWorldColour(light, plate, 4.5, 5.6);
            expect(contrastRatio(rgbOf(light), plate), id).toBeGreaterThan(5.6);
            expect(fitted.mix, id).toBe(0);
            expect(fitted.darken, id).toBeGreaterThan(0);
            expect(worldKeyFor(id).label).toBe(fitted.hex);
            const lessDark = mixRgb(rgbOf(light), [...WORLD_KEY_INK], fitted.darken - 0.01);
            expect(contrastRatio(lessDark, plate), id).toBeGreaterThan(5.6);
        }
        // A key has no ceiling: a bright one stays as it is.
        expect(worldKeyFor('halcyon-apex').key).toBe(ODYSSEY_THEME_PASSAGE_PALETTES['halcyon-apex'][2]);
    });

    it('leaves a colour that already reads alone, and mixes a dark one toward cream only as far as it must', () => {
        const [, , winterSecond] = ODYSSEY_THEME_PASSAGE_PALETTES.winter;
        expect(worldKeyFor('winter').key).toBe(winterSecond);
        const [pyreLight, , pyreSecond] = ODYSSEY_THEME_PASSAGE_PALETTES.pyrestorm;
        const plate = effectivePlate(rgbOf(pyreLight));
        const dark = fitWorldColour(pyreSecond, plate, 3);
        expect(dark.mix).toBeGreaterThan(0);
        const lessMixed = mixRgb(rgbOf(pyreSecond), [255, 246, 233], dark.mix - 0.01);
        expect(contrastRatio(lessMixed, plate)).toBeLessThan(3);
    });

    it('has no key for a theme without a palette', () => {
        expect(worldKeyFor('no-such-world')).toBeNull();
        expect(worldKeyFor('')).toBeNull();
        expect(worldKeyFor(null)).toBeNull();
        expect(worldKeyFor(undefined)).toBeNull();
        expect(worldKeyFor('constructor')).toBeNull();
    });
});

describe('the world key on the page', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('writes the four properties for a world, removes them for none, and skips a repeat', () => {
        const root = fakeRoot();
        const key = applyWorldKey('forest', root);
        expect(root.props.get(WORLD_KEY_PROPERTIES.key)).toBe(key.key);
        expect(root.props.get(WORLD_KEY_PROPERTIES.keyRgb)).toBe(key.keyRgb);
        expect(root.props.get(WORLD_KEY_PROPERTIES.label)).toBe(key.label);
        expect(root.props.get(WORLD_KEY_PROPERTIES.labelRgb)).toBe(key.labelRgb);
        expect(root.dataset.worldKey).toBe('forest');
        const writes = root.style.setProperty.mock.calls.length;
        applyWorldKey('forest', root);
        expect(root.style.setProperty.mock.calls.length).toBe(writes);
        expect(applyWorldKey('no-such-world', root)).toBeNull();
        expect(root.props.size).toBe(0);
        expect(root.dataset.worldKey).toBe('');
    });

    it('follows THEME_CHANGED from the event bus, and sets the world on screen once at install', () => {
        const root = fakeRoot();
        vi.stubGlobal('document', { documentElement: root });
        vi.stubGlobal('window', { serenityBlocks: { themeManager: { activeTheme: {}, activeThemeName: 'winter' } } });
        installWorldKey();
        expect(root.dataset.worldKey).toBe('winter');
        eventBus.emit(EVENTS.THEME_CHANGED, { themeName: 'cinder-drift' });
        expect(root.dataset.worldKey).toBe('cinder-drift');
        expect(root.props.get('--sb-world-key')).toBe(worldKeyFor('cinder-drift').key);
        eventBus.emit(EVENTS.THEME_CHANGED, { themeName: 'not-a-theme' });
        expect(root.props.has('--sb-world-key')).toBe(false);
        // Installing again adds no second listener.
        installWorldKey();
        root.style.setProperty.mockClear();
        eventBus.emit(EVENTS.THEME_CHANGED, { themeName: 'winter' });
        expect(root.style.setProperty).toHaveBeenCalledTimes(4);
    });

    it('is set by the event, never by a frame loop or a raw window listener', () => {
        const file = readFileSync(path.resolve(__dirname, '../../src/ui/keystone/world-key-root.js'), 'utf8');
        expect(file).toContain('eventBus.on(EVENTS.THEME_CHANGED');
        expect(file).not.toMatch(/requestAnimationFrame|addEventListener|setInterval/);
        expect(readFileSync(path.resolve(__dirname, '../../src/ui/main-menu/main-menu.js'), 'utf8'))
            .toContain('installWorldKey();');
    });
});
