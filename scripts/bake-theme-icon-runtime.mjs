#!/usr/bin/env node
/**
 * The theme icons the game ships, made from their PNG masters.
 *
 * A master is `src/themes/<id>/<id>-theme-icon.png`: a 512 px disc on transparent ground. The
 * icon bake makes it, and the tests and the Odyssey's passage palettes read it. The game itself
 * loads the master's twin, `<id>-theme-icon.avif`, a sixth of the size: the 63 masters are
 * 26.6 MB, their twins 4.3 MB, and no picture is told from its master at four times its size
 * (docs/ODYSSEY_PERF_AUDIT_2026-12-09.md §14, step 6). `theme-icon-runtime.manifest.json` holds
 * each twin's hash under its master's (hashes only: a theme's name is not repeated there), and
 * `tests/unit/theme-icon-runtime.test.js` fails when a master has changed and this script has
 * not been run.
 *
 *   node scripts/bake-theme-icon-runtime.mjs [--sharp=<folder>] [--force] [theme ids…]
 *
 * The encoder is sharp (libvips), which is not one of this repo's packages: a twin is made once
 * when an icon changes, and nothing in the build or the tests needs the encoder. Install it in
 * any folder outside the repo (`npm install sharp`) and pass that folder as `--sharp=`.
 */
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
    existsSync, readdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** What a twin is. Change these and every twin is made again. */
export const THEME_ICON_RUNTIME = Object.freeze({
    format: 'avif',
    quality: 90,
    effort: 6,
    chromaSubsampling: '4:4:4',
});

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const themesDir = path.join(root, 'src/themes');
const manifestFile = path.join(themesDir, 'theme-icon-runtime.manifest.json');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

function loadSharp(folder) {
    const from = folder ? path.join(path.resolve(folder), 'from-here.js') : fileURLToPath(import.meta.url);
    try {
        return createRequire(from)('sharp');
    } catch (error) {
        console.error(`sharp was not found${folder ? ` in ${folder}` : ''}: ${error.message}`);
        console.error('Install it in a folder outside the repo (npm install sharp) and pass --sharp=<that folder>.');
        process.exit(1);
        return null;
    }
}

async function main() {
    const args = process.argv.slice(2);
    const flag = (name) => (args.find((a) => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
    const force = args.includes('--force');
    const only = args.filter((a) => !a.startsWith('--'));
    const sharp = loadSharp(flag('sharp'));

    const previous = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : { icons: {} };
    const sameRecipe = JSON.stringify(previous.recipe) === JSON.stringify(THEME_ICON_RUNTIME);
    const icons = {};
    let made = 0;
    let masterBytes = 0;
    let twinBytes = 0;

    const hasMaster = (id) => existsSync(path.join(themesDir, id, `${id}-theme-icon.png`));
    const ids = readdirSync(themesDir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && hasMaster(entry.name))
        .map((entry) => entry.name)
        .sort();

    for (const id of ids) {
        const masterFile = path.join(themesDir, id, `${id}-theme-icon.png`);
        const twinFile = path.join(themesDir, id, `${id}-theme-icon.${THEME_ICON_RUNTIME.format}`);
        const master = readFileSync(masterFile);
        const masterHash = sha256(master);
        const kept = previous.icons?.[masterHash];
        const fresh = !force && sameRecipe && kept && existsSync(twinFile)
            && sha256(readFileSync(twinFile)) === kept.runtime;
        if (!fresh && (only.length === 0 || only.includes(id))) {
            // eslint-disable-next-line no-await-in-loop -- one encode at a time: each uses every core
            const twin = await sharp(master)
                .avif({
                    quality: THEME_ICON_RUNTIME.quality,
                    effort: THEME_ICON_RUNTIME.effort,
                    chromaSubsampling: THEME_ICON_RUNTIME.chromaSubsampling,
                })
                .toBuffer();
            writeFileSync(twinFile, twin);
            made += 1;
            console.log(`${id}: ${(master.length / 1024).toFixed(0)} KB -> ${(twin.length / 1024).toFixed(0)} KB`);
        } else if (!fresh) {
            console.warn(`${id}: its twin is stale and was not asked for`);
        }
        const twin = existsSync(twinFile) ? readFileSync(twinFile) : null;
        if (twin) {
            icons[masterHash] = { runtime: sha256(twin), bytes: twin.length };
            twinBytes += twin.length;
        }
        masterBytes += master.length;
    }

    const sorted = Object.fromEntries(Object.entries(icons).sort(([a], [b]) => a.localeCompare(b)));
    writeFileSync(manifestFile, `${JSON.stringify({ recipe: THEME_ICON_RUNTIME, icons: sorted }, null, 2)}\n`);
    const mb = (bytes) => (bytes / 1e6).toFixed(2);
    console.log(`${ids.length} icons, ${made} made: masters ${mb(masterBytes)} MB, twins ${mb(twinBytes)} MB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    await main();
}
