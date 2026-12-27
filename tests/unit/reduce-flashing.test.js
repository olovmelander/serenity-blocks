/**
 * Settings > Visual > Reduce flashing effects (ADR-0021, src/utils/photosensitivity.js):
 *
 *   - its own switch, read live from the settings, apart from Reduce motion;
 *   - the board's screen flash becomes a slow, soft glow (shared-effects.js);
 *   - every theme post module scales the frame-wide flash it is handed, and the world and sky
 *     flash sites outside the post stack do too (a fitness check: a new theme cannot forget);
 *   - the setting is persisted, synced to the Steam cloud, and mirrored on <html> for the CSS.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import {
    REDUCED_FLASH_SCALE,
    REDUCE_FLASHING_CLASS,
    applyReduceFlashingClass,
    flashScale,
    prefersReducedFlashing,
} from '../../src/utils/photosensitivity.js';
import { SharedEffects } from '../../src/rendering/phaser/shared-effects.js';
import { SteamCloudSyncManager } from '../../src/core/steam/steam-cloud-sync.js';
import { SettingsManager } from '../../src/ui/settings.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('prefersReducedFlashing / flashScale', () => {
    it('reads the setting it is handed', () => {
        expect(prefersReducedFlashing({ reduceFlashing: true })).toBe(true);
        expect(prefersReducedFlashing({ reduceFlashing: false })).toBe(false);
        expect(prefersReducedFlashing({ reducedMotion: true })).toBe(false);
        expect(prefersReducedFlashing(null)).toBe(false);
        expect(flashScale({ reduceFlashing: true })).toBe(REDUCED_FLASH_SCALE);
        expect(flashScale({ reduceFlashing: false })).toBe(1);
    });

    it('reads the live settings main.js keeps on the window, every frame', () => {
        vi.stubGlobal('window', { settings: { reduceFlashing: true } });
        expect(prefersReducedFlashing()).toBe(true);
        expect(flashScale()).toBe(REDUCED_FLASH_SCALE);
        window.settings.reduceFlashing = false;
        expect(flashScale()).toBe(1);
    });

    it('falls back to the settings manager before window.settings exists, and to off headless', () => {
        vi.stubGlobal('window', { settingsManager: { get: () => ({ reduceFlashing: true }) } });
        expect(prefersReducedFlashing()).toBe(true);
        vi.unstubAllGlobals();
        expect(prefersReducedFlashing()).toBe(false);
        expect(flashScale()).toBe(1);
    });

    it('keeps a frame-wide flash under the luminance step WCAG 2.3.1 counts as a flash', () => {
        expect(REDUCED_FLASH_SCALE).toBeGreaterThan(0);
        expect(REDUCED_FLASH_SCALE).toBeLessThan(0.1);
    });

    it('mirrors the setting on the document root for the stylesheet', () => {
        const classes = new Set();
        const root = {
            classList: {
                toggle(name, force) {
                    if (force) classes.add(name);
                    else classes.delete(name);
                    return force;
                },
            },
        };
        expect(applyReduceFlashingClass(true, root)).toBe(true);
        expect(classes.has(REDUCE_FLASHING_CLASS)).toBe(true);
        expect(applyReduceFlashingClass(false, root)).toBe(false);
        expect(classes.has(REDUCE_FLASHING_CLASS)).toBe(false);
        expect(() => applyReduceFlashingClass(true, null)).not.toThrow();
    });
});

describe('the setting', () => {
    it.each([
        ['true', true], ['false', false], [1, true], [0, false], [null, false], [{}, false],
    ])('normalizes saved visual switches from %j and keeps the effect in sync', (raw, active) => {
        const settings = new SettingsManager();
        let profile = JSON.stringify({ reduceFlashing: raw, reducedMotion: raw });
        vi.stubGlobal('localStorage', {
            getItem: () => profile,
            setItem: (key, value) => { profile = value; },
        });
        settings.load();
        const expected = { reduceFlashing: active, reducedMotion: active };
        expect(settings.get()).toMatchObject(expected);
        expect(JSON.parse(profile)).toMatchObject(expected);
        expect(flashScale(settings.get())).toBe(active ? REDUCED_FLASH_SCALE : 1);
        expect(settings.takeStartupEdits()).toEqual([]);
    });

    it('keeps active protection on malformed cloud values until an explicit switch change', () => {
        vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
        const settings = new SettingsManager();
        settings.update({ reduceFlashing: true, reducedMotion: true });
        settings.save({ emitEvent: false });
        const cloud = new SteamCloudSyncManager({ settingsManager: settings });
        cloud._applySettings({ reduceFlashing: [], reducedMotion: null });
        expect(settings.get()).toMatchObject({ reduceFlashing: true, reducedMotion: true });
        expect(flashScale(settings.get())).toBe(REDUCED_FLASH_SCALE);
        cloud._applySettings({ reduceFlashing: false });
        expect(settings.get()).toMatchObject({ reduceFlashing: false, reducedMotion: true });
        expect(flashScale(settings.get())).toBe(1);
    });

    it('is off by default, persisted with the rest, and synced to the Steam cloud', () => {
        const store = new Map();
        vi.stubGlobal('localStorage', {
            getItem: (key) => store.get(key) ?? null,
            setItem: (key, value) => store.set(key, value),
            removeItem: (key) => store.delete(key),
        });
        vi.stubGlobal('window', {
            localStorage: globalThis.localStorage,
            addEventListener() {},
            dispatchEvent() {},
            matchMedia: () => ({ matches: false }),
        });
        const manager = new SettingsManager();
        const sync = new SteamCloudSyncManager({ settingsManager: manager });
        const defaults = { reducedMotion: false, reduceFlashing: false };
        expect(manager.get()).toMatchObject(defaults);
        expect(sync._exportSettings().settings).toMatchObject(defaults);

        for (const reduceFlashing of [true, false]) {
            const switches = { reducedMotion: !reduceFlashing, reduceFlashing };
            manager.update(switches);
            expect(manager.save()).toBe(true);
            const restored = new SettingsManager();
            restored.load();
            expect(restored.get()).toMatchObject(switches);
            expect(sync._exportSettings().settings).toMatchObject(switches);
        }
    });
});

describe('the board\'s screen flash', () => {
    function makeScene(settings) {
        const rectangles = [];
        const tweens = [];
        return {
            rectangles,
            tweens_: tweens,
            cols: 10,
            rows: 20,
            blockSize: 40,
            hiddenRows: 4,
            gameState: { settings },
            cameras: { main: { zoom: 1 } },
            textures: { exists: () => true },
            getQualityConfig: () => ({ particles: true }),
            time: { delayedCall: vi.fn(() => ({ hasDispatched: false, remove() {} })) },
            tweens: { add: vi.fn((cfg) => { tweens.push(cfg); return cfg; }) },
            add: {
                rectangle: vi.fn((x, y, w, h, color, alpha) => {
                    const r = {
                        color, alpha, setScrollFactor: vi.fn(), setDepth: vi.fn(), setBlendMode: vi.fn(), destroy: vi.fn(),
                    };
                    rectangles.push(r);
                    return r;
                }),
            },
        };
    }

    it('is a flat sheet with a hold and a sharp fall when nothing asks otherwise', () => {
        globalThis.window = globalThis.window || {};
        const scene = makeScene({ reduceFlashing: false });
        const fx = new SharedEffects(scene);
        fx._screenFlash(0xffffff, 0.5, 40, 240, 50);
        expect(scene.rectangles[0].alpha).toBe(0.5);
        expect(scene.tweens_[0]).toMatchObject({ delay: 40, duration: 240 });
    });

    it('becomes a slow, soft glow under Reduce flashing: a tenth at most, no hold, a long fall', () => {
        globalThis.window = globalThis.window || {};
        const scene = makeScene({ reduceFlashing: true });
        const fx = new SharedEffects(scene);
        fx._screenFlash(0xffffff, 0.6, 80, 240, 50);
        expect(scene.rectangles[0].alpha).toBeLessThanOrEqual(0.1);
        expect(scene.tweens_[0]).toMatchObject({ delay: 0, duration: 700 });
        fx._screenFlash(0xffffff, 0.2, 80, 900, 50);
        expect(scene.rectangles[1].alpha).toBeCloseTo(0.05, 5);
        expect(scene.tweens_[1]).toMatchObject({ delay: 0, duration: 900 });
    });

    it('is its own switch: Reduce motion alone leaves the flash as it was', () => {
        globalThis.window = globalThis.window || {};
        const scene = makeScene({ reducedMotion: true, reduceFlashing: false });
        const fx = new SharedEffects(scene);
        fx._screenFlash(0xffffff, 0.5, 40, 240, 50);
        expect(scene.rectangles[0].alpha).toBe(0.5);
    });
});

describe('every world that writes a frame-wide flash scales it', () => {
    const themesDir = path.join(ROOT, 'src', 'themes');
    const postModules = readdirSync(themesDir)
        .filter((name) => statSync(path.join(themesDir, name)).isDirectory())
        .flatMap((theme) => readdirSync(path.join(themesDir, theme))
            .filter((file) => file.endsWith('-post.js'))
            .map((file) => `src/themes/${theme}/${file}`));

    it('finds the post stacks', () => {
        expect(postModules.length).toBeGreaterThan(40);
    });

    it.each(postModules)('%s', (file) => {
        const source = read(file);
        if (!/this\.uFlash\.value = /.test(source) && !/const flash = bounded\(frame\.flash\)/.test(source)) return;
        expect(source).toMatch(/flashScale\(\)/);
        expect(source).toContain("utils/photosensitivity.js'");
    });

    it.each([
        ['src/themes/himalayan-peak/himalayan-peak-world.js', /this\.hushDepth \* flashScale\(\)/],
        ['src/themes/himalayan-peak/himalayan-peak-world.js', /trails\.intensity\(this\.reducedMotion \? 0 : flashScale\(\)\)/],
        ['src/themes/crystal-cave/crystal-cave-world.js', /u\.flash\.value = .*flashScale\(\)/],
        ['src/themes/solar-eclipse/solar-eclipse-world.js', /u\.flash\.value = this\.flash \* flashScale\(\)/],
        ['src/themes/starlight/starlight-world.js', /power \* flashScale\(\)/],
        ['src/themes/summer/summer-homestead.js', /this\.uFlash\.value = flashScale\(\) \*/],
        ['src/themes/murmuration/composition/swarm-show.js', /u\.uFlash\.value = this\.skyFlash \* flashScale\(\)/],
        ['src/themes/fluid-dreams/fluid-dreams-world.js', /u\.skyFlash\.value = choreo\.skyFlash \* flashScale\(\)/],
        ['src/themes/chromadelic-highway/chromadelic-highway-world.js', /prefersReducedFlashing\(\) \? 0 :/],
        ['src/themes/voltage-storm/voltage-storm-world.js', /this\.reducedMotion \|\| prefersReducedFlashing\(\)/],
        ['src/themes/rainbow-terraces/rainbow-terraces-world.js', /setReducedMotion\(this\.reduced \|\| prefersReducedFlashing\(\)\)/],
        // A perfect clear's storm light on the whole land, and the blast's thermal in the column.
        ['src/themes/pyrestorm/pyrestorm-world.js', /const fs = flashScale\(\);[\s\S]*stormGlow\.valueAt\(time\) \* 0\.95 \* fs/],
        ['src/themes/pyrestorm/pyrestorm-world.js', /1\.5 \* this\.thermalPower \* fs/],
        // A quad's sunburst over a third of the sky, and a level's scan bar across all of it.
        ['src/themes/neon-dusk/neon-dusk-world.js', /this\.raySwell\.valueAt\(t\) \* flashScale\(\)/],
        ['src/themes/neon-dusk/neon-dusk-world.js', /this\.quadSwell\.valueAt\(t\) \* flashScale\(\)/],
        ['src/themes/neon-dusk/neon-dusk-world.js', /this\.scan\.energy \* envelope \* flashScale\(\)/],
        // Lightning far inside a cloud bank (a clock happening, and a deep chain's answer).
        ['src/themes/painted-ages/painted-ages-world.js', /const scale = flashScale\(\);[\s\S]*h\.age\)[^;]*\* scale;[\s\S]*stormFlickerAt\) \* scale;/],
        // Parhelion has no flash in its post: its frame-wide lights are written by the optics
        // state. The burst of shafts round the stone, the night a perfect clear opens, and the
        // rings that cross the plain.
        ['src/themes/parhelion/sim/parhelion-optics-state.js', /this\._channel\(CH_RAYS, t\) \* flash/],
        ['src/themes/parhelion/sim/parhelion-optics-state.js', /this\._channel\(CH_NIGHT, t\)\) \* flash/],
        ['src/themes/parhelion/sim/parhelion-optics-state.js', /crests\[0\] = clamp01\(this\._channel\(CH_SUNBURST, t\)\) \* flash/],
        ['src/themes/parhelion/sim/parhelion-optics-state.js', /crests\[1\] = clamp01\(cross\) \* flash/],
        ['src/themes/parhelion/sim/parhelion-optics-state.js', /crests\[2\] = clamp01\(starry\) \* flash/],
        ['src/themes/parhelion/sim/parhelion-optics-state.js', /strength \* \(0\.4 \+ 0\.6 \* flash\)/],
    ])('%s', (file, pattern) => {
        expect(read(file)).toMatch(pattern);
    });
});
