#!/usr/bin/env node
/**
 * The loading screens' sky (public/styles/main.css: `.sb-starfield`, `.sb-void-motes`): every star
 * and every rising mote as a box-shadow at a place of its own, in viewport units, drawn from a
 * seed. Tiled gradients drew rows and columns the eye picked out; these never tile.
 * And the motes of the boot's small flock (`.startup-logo__flock`): two bands on the ring round
 * the logo, placed as shares of the ring's radius, in the great flock's own colours.
 *
 *   node scripts/generate-loading-sky.mjs          rewrite the two blocks in main.css
 *   node scripts/generate-loading-sky.mjs --check  exit 1 if main.css differs from what this writes
 *
 * The draw is seeded, so a run changes nothing unless the numbers below change. The motes are
 * each drawn twice, one screen apart, so the rise (`sb-motes-rise`, one screen) loops seamlessly.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), '../public/styles/main.css');

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const STAR_COLOURS = ['#e2f6ff', '#d9e4ff', '#fff3e0', '#c9eeff', '#cfc0ef', '#b7dbe5', '#e8e0ff', '#d4f4f2'];
const STAR_ALPHA = ['59', '80', 'a6', 'cc', 'f2'];

/** A group of stars: most faint points, a fifth a little larger, one in twenty bright and soft. */
function stars(seed, count) {
    const rnd = mulberry32(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
        // Thicker toward the top of the sky; the host's mask thins them toward the light below.
        const x = (rnd() * 116).toFixed(2);
        const y = (rnd() ** 1.25 * 116).toFixed(2);
        const kind = rnd();
        const colour = STAR_COLOURS[Math.floor(rnd() * STAR_COLOURS.length)];
        let blur = '0';
        let spread = '0';
        let alpha;
        if (kind > 0.95) {
            blur = '1.4px';
            spread = '0.7px';
            alpha = 'f2';
        } else if (kind > 0.74) {
            spread = '0.35px';
            alpha = STAR_ALPHA[2 + Math.floor(rnd() * 3)];
        } else {
            alpha = STAR_ALPHA[Math.floor(rnd() * 4)];
        }
        out.push(`${x}vw ${y}vh ${blur} ${spread} ${colour}${alpha}`);
    }
    return out;
}

/** A depth of rising motes, each drawn again one screen lower. */
function motes(seed, count, colours, spread) {
    const rnd = mulberry32(seed);
    const out = [];
    for (let i = 0; i < count; i++) {
        const x = (rnd() * 110 - 5).toFixed(2);
        const y = rnd() * 100;
        const colour = colours[Math.floor(rnd() * colours.length)];
        const size = (spread[0] + rnd() * (spread[1] - spread[0])).toFixed(2);
        out.push(`${x}vw ${y.toFixed(2)}vh 0 ${size}px ${colour}`);
        out.push(`${x}vw ${(y + 100).toFixed(2)}vh 0 ${size}px ${colour}`);
    }
    return out;
}

/** A standard normal draw. */
const gaussian = (rnd) => Math.sqrt(-2 * Math.log(1 - rnd() * 0.9995)) * Math.cos(2 * Math.PI * rnd());

/** The great flock's spectrum along it: lavender at its head, aqua through its body, mint at its tail. */
const FLOCK_SPECTRUM = [[184, 164, 255], [158, 232, 237], [197, 241, 207]];
function flockColour(s, alpha) {
    const x = Math.min(0.9999, Math.max(0, s)) * (FLOCK_SPECTRUM.length - 1);
    const i = Math.floor(x);
    const t = x - i;
    const c = FLOCK_SPECTRUM[i].map((v, k) => Math.round(v + (FLOCK_SPECTRUM[i + 1][k] - v) * t));
    const hex = (v) => Math.round(v).toString(16).padStart(2, '0');
    return `#${hex(c[0])}${hex(c[1])}${hex(c[2])}${hex(Math.min(1, Math.max(0, alpha)) * 255)}`;
}

/**
 * A band of the small flock: motes on a circle of radius --r (the ring's half width; its wrapper
 * squashes the circle into the ring's ellipse), over `span` degrees behind its head. Like the
 * great flock (src/ui/intro-world/intro-world-core.js `buildMurmurationSeeds`), most of them fly
 * in fine streams, each a strand at one place across the band over a stretch of its length, so
 * it reads as silk and not as spray; the rest are loose dust with a few stragglers. It is thick
 * in its body and thins to wisps at both ends.
 */
function flockBand(seed, count, span, { width = 0.03, light = 1 } = {}) {
    const rnd = mulberry32(seed);
    const streams = Array.from({ length: 7 }, () => {
        const reach = 0.4 + 0.6 * rnd();
        const from = (1 - reach) * rnd();
        return {
            at: gaussian(rnd) * width * 0.7, from, to: from + reach, bright: 0.55 + 0.45 * rnd(),
        };
    });
    const out = [];
    for (let i = 0; i < count; i++) {
        let s = Math.min(1, Math.max(0, 0.48 + gaussian(rnd) * 0.22));
        let across;
        let bright = 0.5 + 0.5 * rnd();
        if (rnd() < 0.7) {
            const stream = streams[Math.floor(rnd() * streams.length)];
            s = stream.from + (stream.to - stream.from) * s;
            across = stream.at + gaussian(rnd) * width * 0.07;
            bright = stream.bright * (0.8 + 0.2 * rnd());
        } else {
            across = gaussian(rnd) * width * (rnd() < 0.1 ? 2.6 : 1);
        }
        const body = Math.sin(Math.PI * Math.min(1, Math.max(0, s))) ** 0.6;
        const radius = 1 + across * (0.3 + 0.7 * body);
        // Its head is at the top and its body trails clockwise behind it: it flies the way the
        // great flock does (anticlockwise on the screen), head first.
        const angle = ((s * span - 90) * Math.PI) / 180;
        const x = (radius * Math.cos(angle)).toFixed(4);
        const y = (radius * Math.sin(angle)).toFixed(4);
        const spark = rnd() ** 4;
        const size = (0.16 + spark * 0.85).toFixed(2);
        const alpha = (0.45 + 0.55 * bright) * (0.3 + 0.7 * body) * light;
        const glow = spark > 0.5 ? '3px' : '0.5px';
        out.push(`calc(var(--r) * ${x}) calc(var(--r) * ${y}) ${glow} ${size}px ${flockColour(s + (rnd() - 0.5) * 0.36, alpha)}`);
    }
    return out;
}

const wrap = (items, perLine) => {
    const lines = [];
    for (let i = 0; i < items.length; i += perLine) lines.push(`        ${items.slice(i, i + perLine).join(', ')}`);
    return lines.join(',\n');
};

const STAR_BLOCK = `/* Every star stands at a place of its own (a box-shadow in viewport units, generated once with a
   seeded draw), so the sky never tiles: tiled gradients drew rows and columns the eye picked out.
   Two groups, so they can twinkle against each other. */
.sb-starfield::before {
    box-shadow:
${wrap(stars(1913, 150), 3)};
}
.sb-starfield::after {
    --sb-star-min: 0.18;
    --sb-star-max: 0.7;
    box-shadow:
${wrap(stars(2741, 130), 3)};
    animation-duration: 6.7s;
    animation-delay: -4.3s;
}
`;

const MOTE_BLOCK = `.sb-void-motes i {
    position: absolute;
    left: 0;
    top: 0;
    width: 1px;
    height: 1px;
    border-radius: 50%;
    /* Every mote at a place of its own (generated once with a seeded draw; tiled gradients drew
       a grid), each drawn again one screen lower: the rise loops seamlessly after one screen. */
    box-shadow:
${wrap(motes(4177, 64, ['#fff6e9e6', '#c9bcffd9', '#bdf2f4cc'], [0.15, 0.32]), 4)};
    opacity: 0.55;
    animation: sb-motes-rise 70s linear infinite;
    will-change: transform;
}
.sb-void-motes i + i {
    box-shadow:
${wrap(motes(8233, 22, ['#fff6e9b3', '#b8a4ffb3'], [0.4, 0.55]), 4)};
    opacity: 0.42;
    animation-duration: 44s;
}
`;

const FLOCK_BLOCK = `.startup-logo__flock b::before {
    content: '';
    position: absolute;
    left: 50%;
    top: 50%;
    width: 1px;
    height: 1px;
    border-radius: 50%;
    /* Generated (scripts/generate-loading-sky.mjs): each mote a share of the ring's radius. */
    box-shadow:
${wrap(flockBand(6151, 300, 150, { width: 0.022 }), 2)};
}
.startup-logo__flock b + b::before {
    box-shadow:
${wrap(flockBand(7307, 170, 100, { width: 0.018, light: 0.9 }), 2)};
}
`;

/** Replace what stands between two markers (the first kept as the block's own start). */
function replaceBlock(css, from, to, block) {
    const start = css.indexOf(from);
    const end = css.indexOf(to, start);
    if (start < 0 || end < 0) throw new Error(`generate-loading-sky: could not find "${from}" … "${to}" in main.css`);
    return css.slice(0, start) + block + css.slice(end);
}

const before = readFileSync(FILE, 'utf8');
const newline = before.includes('\r\n') ? '\r\n' : '\n';
let css = before.replace(/\r\n/g, '\n');
css = replaceBlock(css, '.sb-void-motes i {', '.sb-starfield {', MOTE_BLOCK);
css = replaceBlock(css, '/* Every star stands at a place of its own', '.sb-void-stars {', STAR_BLOCK);
css = replaceBlock(css, '.startup-logo__flock b::before {', '/* (the end of the small flock) */', FLOCK_BLOCK);
const after = css.replace(/\n/g, newline);

if (process.argv.includes('--check')) {
    if (after !== before) {
        console.error('generate-loading-sky: public/styles/main.css is out of date; run node scripts/generate-loading-sky.mjs');
        process.exit(1);
    }
    console.log('generate-loading-sky: main.css is up to date');
} else {
    if (after !== before) writeFileSync(FILE, after);
    console.log(after === before ? 'generate-loading-sky: nothing to change' : 'generate-loading-sky: main.css rewritten');
}
