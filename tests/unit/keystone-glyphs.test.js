/**
 * Keystone glyphs (src/ui/components/cosmic-icons.js): the icons that name a place in the game
 * have distinct silhouettes, index.html's static copies are the module's drawings,
 * the settings sprite resolves every reference, and no stock icon set creeps back in.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COSMIC_ICON_NAMES, csIconInner } from '../../src/ui/components/cosmic-icons.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const html = readFileSync(path.join(repoRoot, 'index.html'), 'utf8');

const IDENTITY = ['mode-single', 'mode-infinity', 'mode-stillfall', 'mode-local', 'mode-online', 'mode-serenity',
    'mode-sukha', 'mode-odyssey', 'records', 'replays', 'settings', 'themes', 'breathing', 'note'];
const MODES = {
    single: 'mode-single',
    infinity: 'mode-infinity',
    stillfall: 'mode-stillfall',
    'local-multiplayer': 'mode-local',
    'online-multiplayer': 'mode-online',
    serenity: 'mode-serenity',
    sukha: 'mode-sukha',
    odyssey: 'mode-odyssey',
};
const DOCK = {
    'serenity-hub-icon': 'lotus', 'highscores-icon-btn': 'records', 'open-replays-btn': 'replays', 'settings-btn-global': 'settings',
};
const SPRITE = {
    sliders: 'sliders',
    display: 'display',
    audio: 'volume',
    visual: 'visual',
    pad: 'gamepad',
    home: 'home',
    lotus: 'lotus',
    keyboard: 'keyboard',
    tip: 'tip',
    power: 'power',
    // The pause plate's rows (docs/MENU_UI_OVERHAUL_2026-10.md §12).
    cycle: 'cycle',
    map: 'map',
    chevron: 'chevron',
    code: 'code',
    document: 'document',
};

/** The drawing inside the first <svg> after `marker`. */
function svgAfter(marker) {
    const at = html.indexOf(marker);
    expect(at, `${marker} in index.html`).toBeGreaterThanOrEqual(0);
    const open = html.indexOf('<svg', at);
    const body = html.indexOf('>', open) + 1;
    return { tag: html.slice(open, body), inner: html.slice(body, html.indexOf('</svg>', body)) };
}

describe('Keystone glyphs', () => {
    it('uses a distinct silhouette for each destination, even without colour', () => {
        const destinations = [...IDENTITY, 'lotus'];
        const drawings = destinations.map((name) => {
            expect(COSMIC_ICON_NAMES).toContain(name);
            const svg = csIconInner(name);
            expect(svg).toContain('<path');
            expect(svg).not.toMatch(/cs-tile|#[0-9a-f]{3}/i);
            return svg;
        });
        expect(new Set(drawings).size).toBe(destinations.length);
    });

    it('draws each main-menu mode with its module glyph', () => {
        for (const [mode, glyph] of Object.entries(MODES)) {
            const { tag, inner } = svgAfter(`data-mode="${mode}"`);
            expect(tag).toContain('stroke-width="1.8"');
            expect(inner, mode).toBe(csIconInner(glyph));
        }
    });

    it('draws the dock, the play rail and the corner tiles with their module glyphs', () => {
        for (const [proxy, glyph] of Object.entries(DOCK)) {
            expect(svgAfter(`data-proxy="${proxy}"`).inner, proxy).toBe(csIconInner(glyph));
        }
        expect(svgAfter('<div id="serenity-hub-icon"').inner).toBe(csIconInner('lotus'));
        expect(svgAfter('<button id="settings-btn-global"').inner).toBe(csIconInner('settings'));
        expect(svgAfter('<div id="open-replays-btn"').inner).toBe(csIconInner('replays'));
        expect(svgAfter('<div id="highscores-icon-btn"').inner).toBe(csIconInner('records'));
        expect(svgAfter('<div class="headphone-badge">').inner).toBe(csIconInner('headphones'));
    });

    it('pairs the replay file controls and keeps the static import drawing in sync', () => {
        expect(svgAfter('id="import-demo-btn"').inner).toBe(csIconInner('import-file'));
        expect(csIconInner('import-file')).not.toBe(csIconInner('export-file'));
        expect(csIconInner('export-file')).not.toBe(csIconInner('send'));
    });

    it('keeps one settings sprite whose symbols are the module glyphs and resolve every reference', () => {
        const symbols = Object.fromEntries([...html.matchAll(/<symbol id="([a-z-]+)" viewBox="0 0 24 24">([\s\S]*?)<\/symbol>/g)]
            .map(([, id, inner]) => [id, inner]));
        expect(Object.keys(symbols).sort()).toEqual(Object.keys(SPRITE).map((id) => `sb-ico-${id}`).sort());
        for (const [id, glyph] of Object.entries(SPRITE)) expect(symbols[`sb-ico-${id}`], id).toBe(csIconInner(glyph));
        for (const [, ref] of html.matchAll(/<use href="#([a-z-]+)"/g)) expect(symbols, ref).toHaveProperty(ref);
    });

    it('ships no stock icon-set drawings (Feather, Lucide, Material)', () => {
        const STOCK = [
            'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2', // Feather users
            'M12 2a15.3 15.3 0 0 1 4 10', // Feather globe
            'M3 20L8 10L13 15L21 4', // a trending-up chart
            'M18 2H6v7a6 6 0 0 0 12 0V2Z', // Lucide trophy
            '14.5 17.5 3 6 3 3 6 3 17.5 14.5', // Lucide swords
            'M12 3C7.58 3 4 6.58 4 11v7', // Material headset
            'M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77', // Feather star
            'M20 6L9 17L4 12', // Feather check
        ];
        const files = ['index.html'];
        const walk = (dir) => readdirSync(path.join(repoRoot, dir)).forEach((name) => {
            const rel = path.join(dir, name);
            if (statSync(path.join(repoRoot, rel)).isDirectory()) walk(rel);
            else if (/\.(js|html)$/.test(name) && !/\.test\.js$/.test(name)) files.push(rel);
        });
        walk('src/ui');
        walk('src/core/game-modes');
        for (const file of files) {
            const text = readFileSync(path.join(repoRoot, file), 'utf8');
            for (const signature of STOCK) expect(text.includes(signature), `${signature} in ${file}`).toBe(false);
        }
    });
});

/** Every .js under src/ui and src/core/game-modes, and index.html: where the icons are drawn. */
function uiSources() {
    const files = [path.join(repoRoot, 'index.html')];
    const walk = (dir) => readdirSync(dir).forEach((name) => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.js$/.test(name) && !/\.test\.js$/.test(name) && name !== 'cosmic-icons.js') files.push(full);
    });
    walk(path.join(repoRoot, 'src/ui'));
    walk(path.join(repoRoot, 'src/core/game-modes'));
    return files.map((file) => ({ file: path.relative(repoRoot, file), text: readFileSync(file, 'utf8') }));
}

describe('Keystone glyphs, pass 5 (2026-11-30): every mark in the set', () => {
    const sources = uiSources();
    const all = sources.map(({ text }) => text).join('\n');

    it('keeps no glyph that nothing draws (names, sprite symbols or index.html static copies)', () => {
        const staticCopies = new Set([...Object.values(MODES), ...Object.values(DOCK), 'headphones', 'import-file']);
        const orphans = COSMIC_ICON_NAMES.filter((name) => !staticCopies.has(name)
            && !all.includes(`'${name}'`) && !all.includes(`"${name}"`) && !all.includes(`#sb-ico-${name}"`));
        expect(orphans).toEqual([]);
        // Retired on 2026-11-30: the gear (Settings is the sliders) and the unused alias.
        for (const name of ['gear', 'audio', 'square', 'globe', 'heart-glow', 'sukha-flow']) {
            expect(COSMIC_ICON_NAMES, name).not.toContain(name);
        }
    });

    it('separates the two local wells and keeps their stacks clear of both walls', () => {
        const inner = csIconInner('mode-local');
        const half = 1.8 / 2;
        // A 3-unit curve at either end of the floor joins the vertical walls.
        const wells = /M(\d+) 3v14q0 3 3 3h(\d+)q3 0 3-3V3m(\d+) 0v14q0 3 3 3h(\d+)q3 0 3-3V3/.exec(inner);
        expect(wells).toBeTruthy();
        const [left, floor, gap, rightFloor] = wells.slice(1).map(Number);
        const width = floor + 6;
        expect(gap - half * 2).toBeGreaterThanOrEqual(1.6);
        const stacks = [...inner.matchAll(/M([\d.]+) (\d+)q0-1\.5 1\.5-1\.5T([\d.]+) (\d+)v(\d+)h-3Z/g)];
        expect(stacks).toHaveLength(2);
        [[left, width], [left + width + gap, rightFloor + 6]].forEach(([x, w], i) => {
            const [, start, y, end, top, height] = stacks[i].map(Number);
            expect(end - start).toBe(3);
            expect(top).toBe(y);
            expect(start - x - half).toBeGreaterThanOrEqual(0.6);
            expect(x + w - end - half).toBeGreaterThanOrEqual(0.6);
            expect(20 - y - height - half).toBeGreaterThanOrEqual(0.6);
            expect(y + height).toBeLessThanOrEqual(17);
        });
    });

    it('marks a charm with the set\'s charm glyph and writes no ◆ ◇ ★ ☆ ✦ ▾ ⏸ ⏹ ♪ as marks', () => {
        expect(csIconInner('charm')).toContain('rotate(45 12 12)');
        const TEXT_MARKS = /[◆◇★☆✦▾⏸⏹♪]/u;
        const offenders = sources
            .filter(({ text }) => TEXT_MARKS.test(text.replace(/^\s*(\*|\/\/).*$/gm, '')))
            .map(({ file }) => file);
        expect(offenders).toEqual([]);
    });

    it('draws Odyssey\'s star in one place: the set\'s star, at 1.8, gold once earned', () => {
        const art = readFileSync(path.join(repoRoot, 'src/ui/odyssey/odyssey-orb-art.js'), 'utf8');
        expect(art).toMatch(/export const ODYSSEY_STAR_GLYPH = 'star';/);
        expect(art).toMatch(/ODYSSEY_STAR_SVG = bare\(ODYSSEY_STAR_GLYPH\)/);
        const shared = readFileSync(path.join(repoRoot, 'public/styles/odyssey-shared.css'), 'utf8');
        expect(shared).toMatch(/\.sb-ody-star svg \{[^}]*stroke-width: 1\.8;/);
        expect(shared).toMatch(/\.sb-ody-star\.is-earned svg \{[^}]*fill: var\(--sb-gold\);/);
        // No surface strokes or fills the star on its own any more.
        for (const sheet of ['odyssey-navigator.css', 'odyssey-finale.css', 'odyssey-aaa.css', 'odyssey-flow.css']) {
            const css = readFileSync(path.join(repoRoot, 'public/styles', sheet), 'utf8');
            expect(css, sheet).not.toMatch(/star[^{]*\{[^}]*stroke-width: 1\.[46]/);
            expect(css, sheet).not.toMatch(/star-icon path/);
        }
        // The HUD's star and check come from the set.
        const hud = readFileSync(path.join(repoRoot, 'src/ui/odyssey/OdysseyHUD.js'), 'utf8');
        expect(hud).toContain('starIcon.innerHTML = ODYSSEY_STAR_SVG');
        expect(hud).toContain("csIcon('check', 12)");
    });

    it('plays a replay on the set\'s line play, pause and stop, under a Keystone chip', () => {
        const controls = readFileSync(path.join(repoRoot, 'src/ui/playback-controls.js'), 'utf8');
        expect(controls).toMatch(/pause: csIcon\('pause', 18\)/);
        expect(controls).toMatch(/play: csIcon\('play', 18\)/);
        expect(controls).toMatch(/stop: csIcon\('stop', 18\)/);
        expect(controls).not.toMatch(/fill="currentColor"/);
        expect(html).toMatch(/<div id="demo-indicator" class="demo-indicator sb-chip"/);
        const chip = svgAfter('<div id="demo-indicator"');
        expect(chip.tag).toContain('stroke-width="1.8"');
        expect(chip.inner).toBe(csIconInner('play'));
        const overlays = readFileSync(path.join(repoRoot, 'public/styles/keystone-overlays.css'), 'utf8');
        expect(overlays).toMatch(/#demo-indicator\.demo-indicator\.visible \{[^}]*animation: sb-demo-breathe var\(--sb-breath\)/);
        const main = readFileSync(path.join(repoRoot, 'public/styles/main.css'), 'utf8');
        expect(main).not.toMatch(/\.demo-indicator[^{]*\{/);
        expect(overlays).not.toMatch(/#demo-indicator[^{]*\{[^}]*(16, 185, 129|#10b981)/);
    });

    it('turns the one chevron for every dropdown, the Hub\'s buttons and Serenity\'s world arrows', () => {
        const select = readFileSync(path.join(repoRoot, 'src/ui/components/cosmic-select.js'), 'utf8');
        expect(select).toContain("csIcon('chevron', 16, 'cs-icon--down')");
        const settingsCss = readFileSync(path.join(repoRoot, 'public/styles/keystone-settings.css'), 'utf8');
        const chevronPath = /<path d="([^"]+)"/.exec(csIconInner('chevron'))[1];
        expect(settingsCss).toContain(`path d='${chevronPath}' transform='rotate(90 12 12)'`);
        const bar = readFileSync(path.join(repoRoot, 'src/ui/serenity-mode/serenity-world-bar.js'), 'utf8');
        expect(bar).toContain("csIcon('chevron', 22, 'serenity-world__chevron')");
        expect(bar).not.toMatch(/'[‹›]'/);
        for (const name of ['BreathingTab.js', 'SessionsTab.js', 'ThemeCollectionView.js', 'MusicCollectionView.js']) {
            const text = readFileSync(path.join(repoRoot, 'src/ui/serenity-hub', name), 'utf8');
            expect(text, name).not.toMatch(/aria-hidden="true">[→←]<\/span>/);
        }
    });
});
