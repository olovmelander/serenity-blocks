// @ts-check
/**
 * The world key: the solo HUD borrows the colour of the world on screen (2026-12-01).
 *
 * Every world already has a palette baked from its theme icon
 * (src/core/odyssey/theme-passage-palettes.js: [light, body, second, deep, keyLuminance]). The
 * HUD takes two colours from it:
 * - the key, from `second`, draws the plates' hairlines and frames. It reaches at least 3:1
 *   against the HUD plate's effective colour (the plate over the world's own light);
 * - the label, from `light`, colours the small caps labels and the eyebrows. It reaches at least
 *   4.5:1 against the same plate.
 * A colour short of its floor is mixed toward cream, in steps of 1 %, until it reaches it. Neither
 * may land near coral, the one primary-action colour: a colour whose OKLCH hue falls in coral's
 * band with real chroma turns just past the band's gold edge, keeping its lightness, with no more
 * chroma than Keystone's gold, then is held to its floor again.
 *
 * Pure: no DOM. world-key-root.js writes the result as CSS custom properties when the theme
 * changes. Record: docs/MENU_UI_OVERHAUL_2026-10.md §11.
 */
import { ODYSSEY_THEME_PASSAGE_PALETTES } from '../../core/odyssey/theme-passage-palettes.js';

/** Keystone's cream (--sb-cream): what a colour short of its floor is mixed toward. */
export const WORLD_KEY_CREAM = Object.freeze([255, 246, 233]);

/**
 * The HUD's plates as [r, g, b, alpha] (keystone-solo.css): the ledger's lighter stop, the "Next"
 * caption's plate (the most see-through) and the lightest of the themed ledgers' own fills
 * (Aurora's teal). A plate's effective colour is it over the world's light; the floors are met
 * against the lightest of them, so they hold on every plate the key and label are drawn on.
 */
export const WORLD_KEY_PLATES = Object.freeze([
    Object.freeze([25, 21, 56, 0.92]),
    Object.freeze([12, 10, 30, 0.82]),
    Object.freeze([26, 54, 59, 0.98]),
]);

/** The contrast floors: a hairline (WCAG 1.4.11, 3:1) and small text (1.4.3, 4.5:1). */
export const WORLD_KEY_CONTRAST = Object.freeze({ key: 3, label: 4.5 });

/**
 * Coral's band (--sb-coral #ffac88 sits at OKLCH hue 44): hues from 20 to 70, the reds, salmons,
 * corals and oranges, with chroma of 0.05 or more read as coral's family on the night plates
 * (Blood Moon's red, Cinder Drift's and Pyrestorm's embers, Sunset's orange). Below 20 the
 * crimsons and pinks, from 70 the ambers and golds (gold itself is 85), and greys under 0.05,
 * stay as they are.
 * A colour in the band turns to hue 72, just past its gold edge, with no more chroma than
 * --sb-gold's.
 */
export const CORAL_BAND = Object.freeze({ from: 20, to: 70, minChroma: 0.05 });

/** Keystone's gold (--sb-gold #f3d28d). */
const GOLD_RGB = [243, 210, 141];

/** Mixes toward cream are tried in hundredths. */
const MIX_STEPS = 100;

/** @param {string} hex '#rrggbb' @returns {number[]} [r, g, b] 0..255 */
export function hexToRgb(hex) {
    const h = String(hex).replace('#', '');
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** @param {number[]} rgb @returns {string} '#rrggbb' */
export function rgbToHex(rgb) {
    return `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;
}

const toLinear = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const toGamma = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * (v ** (1 / 2.4)) - 0.055);

/** WCAG relative luminance of an sRGB colour. @param {number[]} rgb */
export function relativeLuminance(rgb) {
    const [r, g, b] = rgb.map(toLinear);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours. @param {number[]} a @param {number[]} b */
export function contrastRatio(a, b) {
    const la = relativeLuminance(a);
    const lb = relativeLuminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** A colour mixed toward another, as CSS color-mix in srgb. @returns {number[]} */
export function mixRgb(from, to, t) {
    return from.map((c, i) => Math.round(c + (to[i] - c) * t));
}

/** The plates over a backdrop; the lightest of them. @param {number[]} backdrop @returns {number[]} */
export function effectivePlate(backdrop) {
    let best = null;
    WORLD_KEY_PLATES.forEach(([r, g, b, a]) => {
        const over = mixRgb(backdrop, [r, g, b], a);
        if (!best || relativeLuminance(over) > relativeLuminance(best)) best = over;
    });
    return best;
}

/** sRGB to OKLCH. @param {number[]} rgb @returns {number[]} [L, C, h in degrees] */
export function rgbToOklch(rgb) {
    const [r, g, b] = rgb.map(toLinear);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const h = (Math.atan2(B, A) * 180) / Math.PI;
    return [L, Math.hypot(A, B), h < 0 ? h + 360 : h];
}

/** OKLCH to linear sRGB (may fall outside 0..1). */
function oklchToLinear([L, C, h]) {
    const rad = (h * Math.PI) / 180;
    const A = C * Math.cos(rad);
    const B = C * Math.sin(rad);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
    return [
        4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
        -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
        -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
}

/** OKLCH to sRGB, chroma reduced until the colour is in gamut. @returns {number[]} */
export function oklchToRgb([L, C, h]) {
    const inGamut = (c) => oklchToLinear([L, c, h]).every((v) => v >= -1e-4 && v <= 1 + 1e-4);
    let chroma = C;
    if (!inGamut(chroma)) {
        let lo = 0;
        let hi = C;
        for (let i = 0; i < 24; i += 1) {
            const mid = (lo + hi) / 2;
            if (inGamut(mid)) lo = mid; else hi = mid;
        }
        chroma = lo;
    }
    return oklchToLinear([L, chroma, h]).map((v) => Math.round(toGamma(Math.min(1, Math.max(0, v)))));
}

/** True when a colour reads as coral's family: its hue in the band, with real chroma. */
export function inCoralBand(rgb) {
    const [, C, h] = rgbToOklch(rgb);
    return C >= CORAL_BAND.minChroma && h >= CORAL_BAND.from && h <= CORAL_BAND.to;
}

/**
 * The colour turned to the band's gold edge: its lightness kept, its chroma no more than gold's
 * (a vivid orange becomes a brass, not a mustard), in gamut.
 */
export function shiftToGold(rgb) {
    const [L, C] = rgbToOklch(rgb);
    return oklchToRgb([L, Math.min(C, rgbToOklch(GOLD_RGB)[1]), CORAL_BAND.to + 2]);
}

/** The least mix toward cream that reaches a contrast floor over a plate. */
function mixToFloor(rgb, plate, floor) {
    for (let step = 0; step <= MIX_STEPS; step += 1) {
        const mixed = mixRgb(rgb, WORLD_KEY_CREAM, step / MIX_STEPS);
        if (contrastRatio(mixed, plate) >= floor) return { rgb: mixed, mix: step / MIX_STEPS };
    }
    return { rgb: [...WORLD_KEY_CREAM], mix: 1 };
}

/**
 * One world colour made fit for the HUD: held to its contrast floor over the plate, turned off
 * coral's band, held to the floor again.
 * @param {string} hex the palette colour
 * @param {number[]} plate the plate's effective colour
 * @param {number} floor the contrast floor
 * @returns {{ hex: string, rgb: number[], mix: number, shifted: boolean, contrast: number }}
 */
export function fitWorldColour(hex, plate, floor) {
    let { rgb, mix } = mixToFloor(hexToRgb(hex), plate, floor);
    let shifted = false;
    // Twice at most: 8-bit rounding can leave a turned colour a hair inside the band.
    for (let turn = 0; turn < 2 && inCoralBand(rgb); turn += 1) {
        shifted = true;
        const turned = mixToFloor(shiftToGold(rgb), plate, floor);
        ({ rgb } = turned);
        mix = Math.min(1, Math.round((mix + turned.mix * (1 - mix)) * 100) / 100);
    }
    return {
        hex: rgbToHex(rgb), rgb, mix, shifted, contrast: contrastRatio(rgb, plate),
    };
}

const cache = new Map();

/**
 * The world key for a theme: the hairline colour and the label colour, with their r, g, b for
 * rgba() rules; null for a theme with no baked palette (the CSS keeps today's look).
 * @param {string|null|undefined} themeId
 * @returns {{ key: string, keyRgb: string, label: string, labelRgb: string }|null}
 */
export function worldKeyFor(themeId) {
    if (!themeId || !Object.prototype.hasOwnProperty.call(ODYSSEY_THEME_PASSAGE_PALETTES, themeId)) return null;
    if (cache.has(themeId)) return cache.get(themeId);
    const [light, , second] = ODYSSEY_THEME_PASSAGE_PALETTES[themeId];
    const plate = effectivePlate(hexToRgb(light));
    const key = fitWorldColour(second, plate, WORLD_KEY_CONTRAST.key);
    const label = fitWorldColour(light, plate, WORLD_KEY_CONTRAST.label);
    const result = Object.freeze({
        key: key.hex,
        keyRgb: key.rgb.join(', '),
        label: label.hex,
        labelRgb: label.rgb.join(', '),
    });
    cache.set(themeId, result);
    return result;
}
