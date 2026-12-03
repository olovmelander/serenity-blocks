/**
 * The start-up as one piece: the photosensitivity warning lifts off the loading screen, and the
 * loading screen opens onto the world (First Light). What these hold is what was measured to
 * matter (docs/INTRO_FIRST_LIGHT_OVERHAUL_2026-10.md, "The start-up"):
 *   - the warning leaves in two steps whose length its module knows;
 *   - the loading screen is painted under the still warning, so nothing is first drawn in the
 *     frame the warning begins to leave;
 *   - every part that arrives or leaves keeps a layer from the first frame;
 *   - the exit opens early onto the world and flings nothing across it;
 *   - no shafts of light stand up from the foot of the frame, on the loading screen or in the
 *     world (the owner's call, 2026-12-02);
 *   - the stars, the motes and the small flock in main.css are what their generator writes.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PHOTOSENSITIVITY_WARNING_FADE_MS } from '../../src/ui/photosensitivity-warning.js';
import { openingState } from '../../src/ui/intro-world/intro-world-core.js';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const css = read('public/styles/main.css');
const photosensitivity = read('public/styles/photosensitivity.css');

/** The declarations of every rule whose selector list holds `selector` as a whole selector. */
function rule(sheet, selector) {
    const pattern = new RegExp(`(?:^|[},])\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:,[^{]*)?\\{([^}]*)\\}`, 'gm');
    const bodies = [...sheet.matchAll(pattern)].map((m) => m[1]);
    return bodies.length ? bodies.join('\n') : null;
}
const keyframes = (name) => css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`))?.[1] ?? null;
const shell = html.slice(html.indexOf('<div id="startup-shell"'), html.indexOf('id="startup-shell-failure"'));

describe('the warning lifts off the loading screen', () => {
    const style = html.match(/<style id="photosensitivity-warning-style">([\s\S]*?)<\/style>/)?.[1] ?? '';

    it('leaves in two steps, its words and then the black, and its module knows how long that is', () => {
        const leaving = style.match(/#photosensitivity-warning\.is-leaving \{([^}]*)\}/)?.[1] ?? '';
        const black = leaving.match(/transition: opacity (\d+)ms [^;]*? (\d+)ms;/);
        expect(black, leaving).not.toBeNull();
        const [duration, delay] = [Number(black[1]), Number(black[2])];
        expect(duration + delay).toBe(PHOTOSENSITIVITY_WARNING_FADE_MS);
        const words = style.match(/\.is-continuing \.photosensitivity-warning__panel \{[^}]*transition: opacity (\d+)ms/);
        // The words are gone before the black has lifted far.
        expect(Number(words[1])).toBeLessThan(delay + duration * 0.4);
        // Reduced motion: no fade at all.
        const reduced = style.slice(style.indexOf('@media (prefers-reduced-motion: reduce)'));
        expect(reduced).toMatch(/\.is-leaving,[\s\S]*transition: none/);
    });

    it('owns the pointer itself: no rule restyles every element of the page as it lifts', () => {
        expect(style).toMatch(/#photosensitivity-warning \{[^}]*cursor: default;/);
        const universal = photosensitivity.match(/body\.photosensitivity-warning-active[^{,]*\*[^{]*\{/g) ?? [];
        // The only universal rule under the body's class pauses the loading screen's own subtree.
        expect(universal.every((selector) => selector.includes('.startup-shell *'))).toBe(true);
    });

    it('paints the loading screen under the still warning: no entrance waits at an unseen first frame', () => {
        // Every element of the loading screen with an entrance (it runs once, from a start that
        // is not the settled look) stands settled while the warning covers it.
        const entrances = ['sb-wake', 'sb-dawn-rise', 'sb-logo-arrive', 'sb-ring-arrive', 'sb-block-settle'];
        const arriving = [...css.matchAll(/(?:^|\n)(\.startup-[\w-]+) \{([^}]*)\}/g)]
            .filter(([, , body]) => entrances.some((name) => new RegExp(`animation: ${name} `).test(body)))
            .map(([, selector]) => selector);
        expect(arriving.sort()).toEqual([
            '.startup-loading', '.startup-logo', '.startup-logo__ring', '.startup-logo__tile',
            '.startup-shell__dawn', '.startup-shell__sky',
        ]);
        const held = photosensitivity.match(/body\.photosensitivity-warning-active \.startup-shell :is\(([^)]*)\) \{\s*animation: none !important;/);
        expect(held).not.toBeNull();
        const list = held[1].split(',').map((s) => s.trim());
        arriving.forEach((selector) => expect(list, selector).toContain(selector));
        // The loops still hold their first frame under it.
        expect(photosensitivity).toMatch(/\.startup-shell \*,[\s\S]*?animation-play-state: paused !important/);
    });
});

describe('the loading screen', () => {
    it('is the night before first light: the light below, the sky, the logo and its small flock', () => {
        expect(shell).toMatch(/startup-shell__dawn[^>]*>\s*<div class="startup-shell__haze sb-void-light"><\/div>\s*<div class="startup-shell__first-light"><\/div>/);
        expect(shell).toMatch(/startup-shell__sky[^>]*>\s*<div class="startup-shell__stars sb-starfield sb-void-stars"><\/div>\s*<div class="startup-shell__motes sb-void-motes"><i><\/i><i><\/i><\/div>/);
        // Two bands of light, each an arc with its motes.
        expect(shell).toContain('<span class="startup-logo__flock"><b><i></i></b><b><i></i></b></span>');
    });

    it('has no shafts of light from the foot of the frame, and neither has the world', () => {
        expect(shell).not.toMatch(/shaft|ray/i);
        expect(css).not.toMatch(/shaft/i);
        expect(openingState(0.3)).not.toHaveProperty('shafts');
        expect(read('src/ui/intro-world/intro-world-sky.js').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/shaft/i);
    });

    it('keeps a layer for every part that arrives or leaves, from the first frame', () => {
        // One made as its animation began, or dropped as it ended, cost a hitch at that moment.
        const layered = {
            '.startup-shell__sky': 'opacity',
            '.startup-shell__dawn': 'opacity',
            '.startup-shell__first-light': 'opacity',
            '.startup-logo': 'opacity',
            '.startup-logo__ring': 'opacity',
            '.startup-loading': 'opacity',
        };
        Object.entries(layered).forEach(([selector, property]) => {
            const body = rule(css, selector);
            expect(body, selector).not.toBeNull();
            expect(body, selector).toMatch(new RegExp(`will-change:[^;]*${property}`));
        });
        expect(css).toMatch(/\.startup-shell::before,\s*\.startup-shell__vignette \{ will-change: opacity; \}/);
        // A band's blurred glow is never drawn again for a scale above it.
        expect(rule(css, '.startup-logo__flock i')).toMatch(/will-change: transform, opacity/);
        expect(rule(css, '.startup-logo__flock b')).toMatch(/will-change: transform/);
    });

    it('moves only by transform and opacity, so it keeps moving while the boot compiles (ADR-0020)', () => {
        const mine = ['sb-wake', 'sb-dawn-rise', 'sb-ring-arrive', 'sb-flock-circle', 'sb-flock-circle-far',
            'sb-breath-ring', 'sb-flock-light', 'sb-flock-light-far', 'sb-dawn-open', 'sb-first-light',
            'sb-ring-release', 'sb-background-open'];
        mine.forEach((name) => {
            const body = keyframes(name);
            expect(body, name).not.toBeNull();
            const properties = [...body.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
            expect(properties.every((p) => p === 'opacity' || p === 'transform'), `${name}: ${properties}`).toBe(true);
        });
    });

    it('keeps the small flock on its ring: the breath never lets go of the ring\'s proportion', () => {
        const proportion = Number(rule(css, '.startup-logo__ring').match(/--sb-ring-h: calc\(var\(--sb-ring-w\) \* ([\d.]+)\)/)[1]);
        expect(rule(css, '.startup-logo__flock')).toContain(`transform: scale(1, ${proportion})`);
        [...keyframes('sb-breath-ring').matchAll(/scale\(([\d.]+), ([\d.]+)\)/g)].forEach(([, x, y]) => {
            expect(Number(y) / Number(x)).toBeCloseTo(proportion, 2);
        });
        // On a narrow screen the ring stays inside the frame.
        expect(rule(css, '.startup-logo__ring')).toMatch(/--sb-ring-w: min\([^;]*, 9\dvw\)/);
    });
});

describe('the loading screen opens onto the world', () => {
    const last = (name) => [...keyframes(name).matchAll(/([\d.]+)%(?:, [\d.]+%)* \{[^}]*opacity: 0/g)].map((m) => Number(m[1]));

    it('opens early: the world\'s own dawn and its flock are the show, not a slow veil over them', () => {
        // The sky is off the world before the flock pours up (about a second into the opening).
        expect(Math.min(...last('sb-background-open'))).toBeLessThanOrEqual(50);
        expect(Math.min(...last('sb-dawn-open'))).toBeLessThanOrEqual(60);
        // The wordmark still lands as the title at the end.
        expect(keyframes('sb-wordmark-connect')).toMatch(/84% \{ opacity: 1;/);
    });

    it('flings nothing across the sky: the small flock drifts a little wider and is gone', () => {
        const scales = [...keyframes('sb-ring-release').matchAll(/scale\(([\d.]+)\)/g)].map((m) => Number(m[1]));
        expect(Math.max(...scales)).toBeLessThanOrEqual(1.3);
    });

    it('leaves slowly at first, where the GPU is busiest: no part starts at its top speed', () => {
        const exits = [...css.matchAll(/\.startup-shell\.is-warp-out[^{]*\{([^}]*)\}/g)].map((m) => m[1])
            .flatMap((body) => [...body.matchAll(/animation(?:-timing-function)?: ([^;]*);/g)].map((m) => m[1]));
        expect(exits.length).toBeGreaterThanOrEqual(5);
        exits.forEach((value) => {
            expect(value, value).not.toMatch(/\bease-out\b|\blinear\b/);
            // A curve of its own starts flat (its first control point lies along the time axis).
            const curve = value.match(/cubic-bezier\(([\d.]+), ([\d.]+),/);
            if (curve) expect(Number(curve[2]), value).toBeLessThanOrEqual(Number(curve[1]) * 0.5);
        });
    });
});

describe('the generated sky', () => {
    it('is what scripts/generate-loading-sky.mjs writes: stars, motes and the small flock', () => {
        const script = fileURLToPath(new URL('../../scripts/generate-loading-sky.mjs', import.meta.url));
        const run = spawnSync(process.execPath, [script, '--check'], { encoding: 'utf8' });
        expect(run.status, `${run.stdout}${run.stderr}`).toBe(0);
    });

    it('never tiles: every star and mote stands at a place of its own', () => {
        const stars = css.slice(css.indexOf('.sb-starfield::before {'), css.indexOf('.sb-void-stars {'));
        expect(stars).not.toMatch(/background-size|radial-gradient/);
        const places = [...stars.matchAll(/([\d.]+)vw ([\d.]+)vh/g)].map((m) => `${m[1]},${m[2]}`);
        expect(places.length).toBeGreaterThan(200);
        expect(new Set(places).size).toBe(places.length);
        // The motes are each drawn again one screen lower, so the rise loops without a seam.
        const motes = rule(css, '.sb-void-motes i');
        const ys = [...motes.matchAll(/vw ([\d.]+)vh/g)].map((m) => Number(m[1]));
        expect(ys.length % 2).toBe(0);
        for (let i = 0; i < ys.length; i += 2) expect(ys[i + 1] - ys[i]).toBeCloseTo(100, 1);
    });
});
