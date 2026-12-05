/**
 * Every theme takes every display and visual setting, the same way (owner, 2026-12-05).
 *
 * The settings a theme must take itself, each with the code that shows it does: a theme reads it
 * in its own folder, or in a shared module (src/themes/shared, src/utils, src/playground/effects)
 * it imports. The game-wide settings (display mode, VSync, the cursor, the FPS counter, the theme
 * rotation, the board's own effects) never reach a theme's code and are not listed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { BaseTheme, setGlobalAntialias } from '../../src/themes/base-theme.js';
import { getThemeIds } from '../../src/themes/theme-registry.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const THEMES = path.join(ROOT, 'src/themes');

/** A setting, and the code that shows a theme takes it. */
const CONTRACT = [
    // Settings > Graphics quality, live: a handler of its own, or BaseTheme.watchQualitySetting().
    ['Graphics quality, live', (src) => src.includes('watchQualitySetting(')
        || ((src.includes('settingsChanged') || src.includes('SETTINGS_CHANGED')) && src.includes('effectQuality'))],
    // Settings > Render quality: the pixel ratio the game's render scale sets (BaseTheme).
    ['Render quality', (src) => /getEffectivePixelRatio\(|computeScenePixelRatio\(/.test(src)],
    // Settings > Anti-aliasing (shared/scene-antialias.js).
    ['Anti-aliasing', (src) => src.includes('getAntialiasEnabled(')],
    // Settings > FPS target and When the game is hidden: BaseTheme's frame gate.
    ['FPS target and hidden game', (src) => /safeAnimate\(|shouldRenderFrame\(/.test(src)],
    // Settings > Reduce motion: shared/reduced-motion.js, or the setting itself.
    ['Reduce motion', (src) => /prefersReducedMotion|easedMotion|reducedMotion/.test(src)],
    // Settings > Reduce flashing: utils/photosensitivity.js, or the setting itself.
    ['Reduce flashing', (src) => /flashScale|prefersReducedFlashing|reduceFlashing/.test(src)],
    // Settings > Piece lock ripple.
    ['Piece lock ripple', (src) => src.includes('pieceLockRipple')],
    // Settings > Background combo effects (the world answers your combos).
    ['Background combo effects', (src) => src.includes('backgroundComboEffects')],
    // Settings > Theme-based tetrominos: the theme's pieces.
    ['Theme-based pieces', (src) => src.includes('getTetrominoConfig(')],
];

const IMPORT = /from '((?:\.\.\/)+(?:themes\/shared|shared|utils|playground\/effects)\/[\w./-]+\.js)'/g;

function themeSource(id) {
    const files = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(p);
            else if (entry.name.endsWith('.js')) files.push(p);
        }
    };
    walk(path.join(THEMES, id));
    const seen = new Set(files);
    const texts = files.map((f) => fs.readFileSync(f, 'utf8'));
    // The shared modules it imports, two steps out (a playground effect's own shared imports).
    let frontier = files;
    for (let depth = 0; depth < 2; depth += 1) {
        const next = [];
        for (const file of frontier) {
            const src = fs.readFileSync(file, 'utf8');
            for (const m of src.matchAll(IMPORT)) {
                const target = path.resolve(path.dirname(file), m[1]);
                if (!seen.has(target) && fs.existsSync(target)) {
                    seen.add(target);
                    next.push(target);
                    texts.push(fs.readFileSync(target, 'utf8'));
                }
            }
        }
        frontier = next;
    }
    return texts.join('\n');
}

const ids = getThemeIds();

describe('the theme fleet takes every display and visual setting', () => {
    it('lists the 63 themes', () => {
        expect(ids).toHaveLength(63);
        for (const id of ids) expect(fs.existsSync(path.join(THEMES, id, `${id}-theme.js`)), id).toBe(true);
    });

    it.each(CONTRACT)('%s: every theme', (_setting, takes) => {
        const missing = ids.filter((id) => !takes(themeSource(id)));
        expect(missing).toEqual([]);
    });

    it('Render quality, live: every theme class takes the manager\'s resize (applyGlobalRenderScale)', () => {
        const own = (id) => fs.readFileSync(path.join(THEMES, id, `${id}-theme.js`), 'utf8');
        const missing = ids.filter((id) => !/^ {4}resize\(\w+, \w+\) \{/m.test(own(id)));
        expect(missing).toEqual([]);
    });

    it('Anti-aliasing, live: a theme that rebuilds without start() watches the setting again', () => {
        // stop() takes the watch away; Wolfhour's quality rebuild stops and builds in place.
        const inPlace = ids.filter((id) => themeSource(id).includes('preserveLifecycle'));
        expect(inPlace.length).toBeGreaterThan(0);
        expect(inPlace.filter((id) => !themeSource(id).includes('watchAntialiasSetting('))).toEqual([]);
    });
});

class TestTheme extends BaseTheme {
    constructor() {
        super('serenity-warp');
    }

    async createScene() {
        return undefined;
    }
}

/** Past every microtask queued so far (the watchers' checks, the restart). */
const flush = () => new Promise((resolve) => { setTimeout(resolve, 0); });

describe('BaseTheme settings rebuilds', () => {
    let win;
    beforeEach(() => {
        win = Object.assign(new EventTarget(), { settings: { effectQuality: 'High' } });
        vi.stubGlobal('window', win);
        vi.stubGlobal('document', {
            hidden: false,
            getElementById: () => null,
            querySelectorAll: () => [],
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
    });
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('restartForSettings restarts a running theme once, carrying its run on', async () => {
        const theme = new TestTheme();
        theme.isActive = true;
        theme.time = 12.5;
        theme.level = 3;
        const renderer = {};
        theme.webglRenderer = renderer;
        theme.assetManager = 'assets';
        theme.audioManager = 'audio';
        const start = vi.spyOn(theme, 'start').mockResolvedValue(undefined);
        theme.restartForSettings();
        theme.restartForSettings();
        await flush();
        expect(start).toHaveBeenCalledTimes(1);
        const managers = expect.objectContaining({ assetManager: 'assets', audioManager: 'audio' });
        expect(start).toHaveBeenCalledWith(renderer, managers);
        expect(theme.pendingRestartRun).toEqual({ time: 12.5, level: 3 });
    });

    it('restartForSettings leaves a parked theme to resume(), and a stopped one alone', async () => {
        const theme = new TestTheme();
        const start = vi.spyOn(theme, 'start').mockResolvedValue(undefined);
        theme.isActive = true;
        theme.isPaused = true;
        theme.restartForSettings();
        await flush();
        expect(start).not.toHaveBeenCalled();
        expect(theme.rebuildPending).toBe(true);
        expect(theme.resume()).toBe(false); // the manager restarts it, its run carried

        const stopped = new TestTheme();
        const stoppedStart = vi.spyOn(stopped, 'start').mockResolvedValue(undefined);
        stopped.restartForSettings();
        await flush();
        expect(stoppedStart).not.toHaveBeenCalled();
        expect(stopped.rebuildPending).not.toBe(true);
    });

    it('watchQualitySetting restarts on a new tier only, after the change\'s other listeners, once', async () => {
        const theme = new TestTheme();
        theme.isActive = true;
        const restart = vi.spyOn(theme, 'restartForSettings').mockImplementation(() => {});
        const built = 'High';
        theme.watchQualitySetting(() => win.settings.effectQuality, () => built);

        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { renderScale: 0.75 } }));
        await flush();
        expect(restart).not.toHaveBeenCalled();

        // main.js sets window.settings in its own listener of the same change, after this one.
        win.addEventListener('settingsChanged', () => { win.settings = { effectQuality: 'Medium' }; });
        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { effectQuality: 'Medium' } }));
        await flush();
        expect(restart).toHaveBeenCalledTimes(1);

        // Watching again (a rebuild) replaces the listener: one restart per change, not two.
        theme.watchQualitySetting(() => win.settings.effectQuality, () => built);
        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { effectQuality: 'Medium' } }));
        await flush();
        expect(restart).toHaveBeenCalledTimes(2);

        // stop() clears it with the theme's other tracked listeners.
        theme.clearTrackedResources();
        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { effectQuality: 'Low' } }));
        await flush();
        expect(restart).toHaveBeenCalledTimes(2);
    });

    it('watchAntialiasSetting restarts every theme when the switch moves from what it was built with', async () => {
        setGlobalAntialias(true);
        const theme = new TestTheme();
        theme.isActive = true;
        const restart = vi.spyOn(theme, 'restartForSettings').mockImplementation(() => {});
        theme.watchAntialiasSetting(true);
        expect(restart).not.toHaveBeenCalled();

        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { renderScale: 0.75 } }));
        await flush();
        expect(restart).not.toHaveBeenCalled();

        // main.js sets the global switch in its own listener of the same change.
        const apply = () => setGlobalAntialias(false);
        win.addEventListener('settingsChanged', apply);
        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { enableAntialiasing: false } }));
        await flush();
        expect(restart).toHaveBeenCalledTimes(1);
        win.removeEventListener('settingsChanged', apply);

        // A rebuild in place (createScene again clears the tracked listeners) keeps the watch;
        // stop() takes it away.
        theme.clearTrackedResources();
        win.addEventListener('settingsChanged', apply);
        setGlobalAntialias(true);
        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { enableAntialiasing: false } }));
        await flush();
        expect(restart).toHaveBeenCalledTimes(2);
        theme.stop();
        theme.isActive = true;
        setGlobalAntialias(true);
        win.dispatchEvent(new CustomEvent('settingsChanged', { detail: { enableAntialiasing: false } }));
        await flush();
        expect(restart).toHaveBeenCalledTimes(2);
        win.removeEventListener('settingsChanged', apply);

        // A change made while the theme was building is caught up when the watch begins.
        setGlobalAntialias(false);
        const late = new TestTheme();
        late.isActive = true;
        const lateRestart = vi.spyOn(late, 'restartForSettings').mockImplementation(() => {});
        late.watchAntialiasSetting(true);
        expect(lateRestart).toHaveBeenCalledTimes(1);
        setGlobalAntialias(true);
    });

    it('a completed start watches the switch, with the setting its build read', async () => {
        setGlobalAntialias(true);
        const theme = new TestTheme();
        const watch = vi.spyOn(theme, 'watchAntialiasSetting');
        await theme.start({}, {});
        expect(watch).toHaveBeenCalledWith(true);
        theme.stop();
    });
});
