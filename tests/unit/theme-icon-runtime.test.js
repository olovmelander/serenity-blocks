/**
 * The game ships each theme icon's twin, not its PNG master (scripts/bake-theme-icon-runtime.mjs).
 * A master that changes without its twin being made again would leave the old picture in the
 * game, so the manifest's hashes (each twin's under its master's) are held against the files
 * here. No encoder is needed: the test reads bytes.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { THEME_REGISTRY } from '../../src/themes/theme-registry.js';
import { buildThemeIconLookup } from '../../src/rendering/odyssey/theme-icon-resolver.js';
import { THEME_ICON_RUNTIME } from '../../scripts/bake-theme-icon-runtime.mjs';
import { THEME_THUMBNAIL_EXTENSION, buildThemeThumbnailAssetEntries } from '../../scripts/theme-thumbnail-assets.js';

const ROOT = path.resolve(__dirname, '../..');
const THEMES = path.join(ROOT, 'src/themes');
const manifest = JSON.parse(readFileSync(path.join(THEMES, 'theme-icon-runtime.manifest.json'), 'utf8'));
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const REMAKE = 'run node scripts/bake-theme-icon-runtime.mjs (its header says how)';

const masters = readdirSync(THEMES)
    .filter((id) => existsSync(path.join(THEMES, id, `${id}-theme-icon.png`)))
    .sort();
const twinOf = (id) => path.join(THEMES, id, `${id}-theme-icon.${manifest.recipe.format}`);

/** An AVIF file's brand, the sizes of the images it holds, and whether one of them is an alpha plane. */
function avifSizes(file) {
    const bytes = readFileSync(file);
    const sizes = [];
    let at = bytes.indexOf('ispe', 0, 'latin1');
    while (at >= 0) {
        sizes.push([bytes.readUInt32BE(at + 8), bytes.readUInt32BE(at + 12)]);
        at = bytes.indexOf('ispe', at + 4, 'latin1');
    }
    return { brand: bytes.toString('latin1', 4, 12), sizes, alpha: bytes.includes('auxiliary:alpha', 0, 'latin1') };
}

describe('the theme icons the game ships', () => {
    it('are made by the recipe the script holds', () => {
        expect(manifest.recipe).toEqual({ ...THEME_ICON_RUNTIME });
        expect(`.${manifest.recipe.format}`).toBe(THEME_THUMBNAIL_EXTENSION);
    });

    it('has a twin for every master and nothing else', () => {
        expect(masters.length).toBeGreaterThanOrEqual(63);
        expect(Object.keys(manifest.icons)).toHaveLength(masters.length);
    });

    it.each(masters)('%s: the twin was made from the master as it is now', (id) => {
        const entry = manifest.icons[sha256(path.join(THEMES, id, `${id}-theme-icon.png`))];
        expect(entry, `${id}'s master has changed: ${REMAKE}`).toBeTruthy();
        expect(existsSync(twinOf(id)), `${id} has no twin: ${REMAKE}`).toBe(true);
        expect(sha256(twinOf(id)), `${id}'s twin is not the one the script made: ${REMAKE}`).toBe(entry.runtime);
    });

    it.each(masters)('%s: the twin is a 512 px AVIF with its alpha', (id) => {
        const { brand, sizes, alpha } = avifSizes(twinOf(id));
        expect(brand).toBe('ftypavif');
        expect(alpha).toBe(true);
        expect(sizes.length).toBeGreaterThanOrEqual(1);
        sizes.forEach((size) => expect(size).toEqual([512, 512]));
    });

    it('gives every theme in the registry its twin, from the files a build finds', () => {
        const found = Object.fromEntries(masters.map((id) => {
            const name = `${id}/${id}-theme-icon.${manifest.recipe.format}`;
            return [`../../themes/${name}`, `/assets/${name}`];
        }));
        const lookup = buildThemeIconLookup(THEME_REGISTRY, found);
        const missing = THEME_REGISTRY.filter((theme) => theme.icon && !lookup.has(theme.id)).map((theme) => theme.id);
        expect(missing).toEqual([]);
        THEME_REGISTRY.filter((theme) => theme.icon).forEach((theme) => {
            expect(lookup.get(theme.id), theme.id).toMatch(/-theme-icon\.avif$/);
        });
    });

    it('copies the twins, not the masters, into the desktop build', () => {
        const entries = buildThemeThumbnailAssetEntries({ projectRoot: ROOT });
        expect(entries.length).toBeGreaterThanOrEqual(63);
        entries.forEach((entry) => {
            expect(entry.fileName, entry.themeId).toMatch(/-theme-icon\.avif$/);
            expect(existsSync(entry.sourcePath), entry.sourceRelativePath).toBe(true);
            expect(entry.sourcePath.endsWith(THEME_THUMBNAIL_EXTENSION), entry.sourceRelativePath).toBe(true);
        });
    });
});
