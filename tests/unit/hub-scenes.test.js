import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
    HubScenery, landscape, ridge,
} from '../../src/ui/serenity-hub/hub-scenes.js';
import { WORLD_SCENES } from '../../src/ui/serenity-hub/world-lines.js';
import { journeyLine, paintTide, breathBloom } from '../../src/ui/serenity-hub/hub-score.js';
import { ThemesTab } from '../../src/ui/serenity-hub/ThemesTab.js';
import { MusicTab } from '../../src/ui/serenity-hub/MusicTab.js';
import { THEME_MUSIC_CATALOG } from '../../src/core/progression/theme-music-catalog.js';

afterEach(() => vi.unstubAllGlobals());

// Read the frame header in baseline and progressive JPEGs without a native image dependency.
function landscapeSize(file) {
    const data = readFileSync(file);
    if (data.readUInt16BE(0) !== 0xffd8) throw new Error(`Invalid image in ${file}`);
    for (let i = 2; i + 9 < data.length;) {
        const marker = data.readUInt16BE(i);
        if (marker === 0xffc0 || marker === 0xffc2) {
            return [data.readUInt16BE(i + 7), data.readUInt16BE(i + 5)];
        }
        if (marker === 0xffda || marker === 0xffd9) break;
        i += 2 + data.readUInt16BE(i + 2);
    }
    throw new Error(`Missing frame in ${file}`);
}

describe('Hub landscape previews', () => {
    it('ships a full-size image and deliberate crop for every world', () => {
        expect(Object.keys(WORLD_SCENES).sort()).toEqual(THEME_MUSIC_CATALOG.map((song) => song.themeId).sort());
        for (const { themeId } of THEME_MUSIC_CATALOG) {
            const url = new URL(`../../public/assets/hub-worlds/${themeId}.jpg`, import.meta.url);
            const [width, height] = landscapeSize(url);
            expect(width, themeId).toBeGreaterThanOrEqual(2560);
            expect(height, themeId).toBeGreaterThanOrEqual(1440);
            expect(width * 9, themeId).toBe(height * 16);
            expect(WORLD_SCENES[themeId]?.position, themeId).toMatch(/^(100|[0-9]{1,2})% (100|[0-9]{1,2})%$/);
        }
    });

    it('pairs each collectible world with exactly one bundled landscape and observation', () => {
        const directory = fileURLToPath(new URL('../../public/assets/hub-worlds/', import.meta.url));
        const ids = THEME_MUSIC_CATALOG.map(({ themeId }) => themeId).sort();
        expect(readdirSync(directory).sort()).toEqual(ids.map((id) => `${id}.jpg`));
        expect(Object.keys(WORLD_SCENES).sort()).toEqual(ids);
        expect(new Set(Object.values(WORLD_SCENES).map(({ line }) => line)).size).toBe(ids.length);
        expect(landscape('../test')).toBe('');
        expect(landscape('aether-tides')).toBe('./assets/hub-worlds/aether-tides.jpg');
        expect(ridge(ids.length, 7).match(/class="is-filled"/g)).toHaveLength(7);
    });

    it('starts thumbnail hydration once when the collection refreshes the world list', () => {
        const tab = Object.assign(Object.create(ThemesTab.prototype), {
            active: false,
            refreshCurrentTheme: vi.fn(),
            hydrateVisibleThemeCardIcons: vi.fn(),
            filterDirty: false,
            hub: {},
        });
        tab.collectionView = { activate: () => tab.hydrateVisibleThemeCardIcons() };
        tab.setActive(true);
        tab.setActive(true);
        expect(tab.hydrateVisibleThemeCardIcons).toHaveBeenCalledOnce();
    });

    it('discards late decodes on quick changes and after close', async () => {
        const finish = {};
        vi.stubGlobal('Image', class {
            decode() {
                return new Promise((resolve) => { finish[this.src] = resolve; });
            }
        });
        const layers = [1, 2].map(() => ({
            style: {}, classList: { add: vi.fn(), remove: vi.fn() }, toggleAttribute: vi.fn(),
        }));
        const scene = new HubScenery({
            dataset: { tab: 'themes' }, classList: { contains: () => true }, querySelectorAll: () => layers,
        });
        scene.remember('themes', 'forest.jpg');
        scene.remember('themes', 'ocean.jpg');
        finish['ocean.jpg']();
        await Promise.resolve();
        finish['forest.jpg']();
        await Promise.resolve();
        expect(layers[1].style.backgroundImage).toBe('url("ocean.jpg")');
        scene.remember('themes', 'waves.jpg');
        scene.stop();
        finish['waves.jpg']();
        await Promise.resolve();
        expect(layers[0].style.backgroundImage).toBeUndefined();
    });

    it('names the clear view for each selection and returns to the original shelf on exit', () => {
        const attrs = new Map();
        const art = {
            setAttribute: (key, value) => attrs.set(key, value),
            removeAttribute: (key) => attrs.delete(key),
        };
        const toggle = { setAttribute: vi.fn(), focus: vi.fn(), querySelector: () => ({}) };
        const controls = { '.world-art': art, '.world-view': toggle };
        const scroller = { scrollTop: 780 };
        const tab = Object.assign(Object.create(ThemesTab.prototype), {
            hub: { panel: { classList: { toggle: vi.fn() } }, getScrollContainer: () => scroller },
            tabContainer: { querySelector: (selector) => controls[selector] },
            themes: [{ id: 'forest', displayName: 'Forest' }, { id: 'waves', displayName: 'Waves' }],
            collectionView: { shownThemeId: () => 'forest' },
            previewIds: () => ['forest', 'waves'],
        });
        tab.setPanorama(true);
        tab.setArtworkOnly(true);
        expect(attrs.get('aria-label')).toBe('Show details for Forest');
        tab.updatePreviewNumber('waves');
        expect(attrs.get('aria-label')).toBe('Show details for Waves');
        expect(scroller.scrollTop).toBe(0);
        tab.setPanorama(false);
        expect(attrs.get('aria-label')).toBe('Hide details');
        expect(attrs.has('data-focus-ring')).toBe(false);
        expect(scroller.scrollTop).toBe(780);
        expect(tab.artworkOnly).toBe(false);
        expect(toggle.focus).toHaveBeenLastCalledWith({ preventScroll: true });
    });

    it('walks only visible worlds in both directions without equipping or playing anything', () => {
        let current = 'forest';
        const tab = Object.assign(Object.create(ThemesTab.prototype), {
            themeCardElements: new Map([['forest', {}], ['waves', { hidden: true }], ['aurora', {}]]),
            collectionView: { shownThemeId: () => current, open: (id) => { current = id; }, apply: vi.fn() },
        });
        tab.turnWorld(-1);
        expect(current).toBe('aurora');
        tab.turnWorld(1);
        expect(current).toBe('forest');
        tab.themeCardElements.clear();
        tab.turnWorld(1);
        expect(current).toBe('forest');
        expect(tab.collectionView.apply).not.toHaveBeenCalled();
    });
});

describe('The score and the practice', () => {
    it('uses the real phase lengths, including holds and equal breaths with no pause', () => {
        expect(breathBloom([4, 4, 4, 4])).toContain('--cycle:16s;--in:25%;--full:50%;--out:75%');
        expect(breathBloom([5, 0, 5, 0])).toContain('--cycle:10s;--in:50%;--full:50%;--out:100%');
        expect(journeyLine([])).toBe('');
        const score = journeyLine([{ type: 'active', seconds: 45 }, { type: 'rest', seconds: 15 }]);
        expect(score).toContain('384 42');
        expect(score).toContain('512 42');
    });

    it('uses music energy only when it can animate, respecting both reductions', () => {
        const matches = vi.fn(() => false);
        vi.stubGlobal('document', { hidden: false, documentElement: { matches } });
        vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
        const sound = { musicVolume: 1, getAudioAnalysis: vi.fn(() => ({ bassEnergy: 0.5 })) };
        const bars = [{ dataset: { band: 'bassEnergy' }, style: {} }];
        paintTide(bars, sound);
        expect(bars[0].style.transform).toBe('scaleY(1.11)');
        matches.mockReturnValue(true);
        paintTide(bars, sound);
        expect(matches).toHaveBeenCalledWith('.sb-reduce-motion, .sb-reduce-flashing');
        matches.mockReturnValue(false);
        paintTide(bars, { ...sound, isMuted: true });
        document.hidden = true;
        paintTide(bars, sound);
        expect(sound.getAudioAnalysis).toHaveBeenCalledTimes(1);
    });

    it('uses the observer for playhead width and synchronizes only once on first activation', () => {
        const measure = vi.fn(() => 450);
        const tab = Object.assign(Object.create(MusicTab.prototype), {
            resizeObserver: {},
            nodes: { progressBar: Object.defineProperty({}, 'clientWidth', { get: measure }) },
            collectionView: { activate: vi.fn() },
            syncWithAudioState: vi.fn(),
            syncVolumeControls: vi.fn(),
        });
        tab.setActive(true);
        tab.setActive(true);
        expect(measure).not.toHaveBeenCalled();
        expect(tab.collectionView.activate).toHaveBeenCalledOnce();
        expect(tab.syncWithAudioState).toHaveBeenCalledOnce();
        expect(tab.syncVolumeControls).toHaveBeenCalledOnce();
    });

    it('does not seek to a non-finite position before loading metadata', () => {
        const audioElement = { currentTime: 0, duration: NaN };
        const self = { soundManager: { audioElement }, updateProgressBar: vi.fn() };
        const target = { getBoundingClientRect: () => ({ width: 200, left: 40 }) };
        MusicTab.prototype.seekToPosition.call(self, { currentTarget: target, clientX: 140 });
        expect(audioElement.currentTime).toBe(0);
        audioElement.duration = 90;
        MusicTab.prototype.seekToPosition.call(self, { currentTarget: target, clientX: 140 });
        expect(audioElement.currentTime).toBe(45);
    });
});
