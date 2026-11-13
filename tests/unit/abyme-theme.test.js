/* eslint-disable max-classes-per-file */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import * as THREE from 'three/webgpu';
import AbymeTheme, { QUALITY_PRESETS } from '../../src/themes/abyme/abyme-theme.js';
import { ABYME_TETROMINOS } from '../../src/themes/abyme/abyme-tetrominos.js';
import { calmRectsOf, readLayoutRects } from '../../src/themes/abyme/abyme-board-rects.js';
import { BaseTheme } from '../../src/themes/base-theme.js';
import { THEME_REGISTRY, getThemeMeta } from '../../src/themes/theme-registry.js';
import { THEME_URL_PARAMETERS } from '../../src/ui/url-parameters/theme-parameters.js';
import { eventBus, EVENTS } from '../../src/events/event-bus.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const THEME_DIR = path.join(ROOT, 'src/themes/abyme');
const THEME_FILE = path.join(THEME_DIR, 'abyme-theme.js');
const QUALITY_NAMES = ['Minimal', 'Low', 'Medium', 'High', 'Ultra', 'Extreme'];

const rendererState = vi.hoisted(() => ({ candidates: [], init: () => Promise.resolve(), timestamps: false }));

vi.mock('three/webgpu', async (importOriginal) => {
    const actual = await importOriginal();
    class TestRenderer {
        constructor(options) {
            this.options = options;
            this.isWebGPURenderer = true;
            this.backend = { isWebGPUBackend: !options.forceWebGL, trackTimestamp: false };
            this.domElement = { style: {}, setAttribute: vi.fn(), parentNode: null };
            this.init = vi.fn(() => rendererState.init(this));
            this.dispose = vi.fn(() => Promise.resolve());
            this.setAnimationLoop = vi.fn();
            this.setClearColor = vi.fn();
            this.setPixelRatio = vi.fn();
            this.setSize = vi.fn();
            this.getDrawingBufferSize = vi.fn((target) => target.set(1280, 720));
            this.render = vi.fn();
            this.hasFeature = vi.fn(() => rendererState.timestamps);
            this.resolveTimestampsAsync = vi.fn(() => Promise.resolve(4));
            rendererState.candidates.push(this);
        }
    }
    return {
        ...actual,
        WebGPURenderer: TestRenderer,
        // Only the real post (the last block) builds one: nothing here has a GPU to render with.
        RenderPipeline: class {
            constructor() {
                this.render = vi.fn();
                this.dispose = vi.fn();
            }
        },
    };
});

let themes;
let container;
let rafs;
let mediaQuery;
let log;

function deferred() {
    let resolve;
    const promise = new Promise((done) => { resolve = done; });
    return { promise, resolve };
}

const DIRECTOR_HANDLERS = ['onHardDrop', 'onPieceLock', 'onLineClear', 'onCascade', 'onTwist', 'onBackToBack',
    'onPerfectClear', 'calm', 'reset', 'setViewport'];

function createTheme() {
    const theme = new AbymeTheme();
    themes.push(theme);
    vi.spyOn(theme, 'setupGpuResilience').mockImplementation(() => {});
    vi.spyOn(theme, 'buildScene').mockImplementation(() => {
        theme.scene = { clear: vi.fn() };
        theme.camera = new THREE.PerspectiveCamera(52, 1, 0.001, 100);
        const traced = (name, impl) => vi.fn((...args) => {
            log.push(name);
            return impl?.(...args);
        });
        const postState = { flash: 0.2, rush: 0 };
        theme.world = {
            postState,
            prepareCamera: vi.fn(),
            setViewport: vi.fn(),
            setReducedMotion: vi.fn(),
            setLevel: vi.fn(),
            setLayout: vi.fn(),
            setPointer: traced('world.setPointer'),
            update: traced('world.update'),
            getPostState: vi.fn(() => postState),
            resetBoard: vi.fn(),
            restoreAncient: vi.fn(),
            gameOver: vi.fn(),
            getDiagnostics: vi.fn(() => ({})),
            dispose: vi.fn(),
        };
        theme.post = {
            update: traced('post.update'),
            setCalmRects: traced('post.setCalmRects'),
            render: vi.fn(),
            setSize: vi.fn(),
            getDiagnostics: vi.fn(() => ({})),
            dispose: vi.fn(),
        };
        const director = {
            level: 1,
            flush: traced('director.flush'),
            onLevelUp: vi.fn((payload) => {
                director.level = Math.round(Number(payload?.level)) || director.level + 1;
            }),
            getDiagnostics: vi.fn(() => ({})),
        };
        for (const handler of DIRECTOR_HANDLERS) director[handler] = vi.fn();
        theme.director = director;
        theme.calm = { rects: [], live: false, strength: 0 };
        theme.applyMotionPreference();
    });
    return theme;
}

async function started() {
    const theme = createTheme();
    await theme.start({ loadTheme: vi.fn() });
    return theme;
}

function modeManager() {
    const handlers = new Map();
    return {
        on: vi.fn((event, handler) => {
            if (!handlers.has(event)) handlers.set(event, new Set());
            handlers.get(event).add(handler);
            return () => handlers.get(event)?.delete(handler);
        }),
        emit(event, data) {
            [...(handlers.get(event) || [])].forEach((handler) => handler(data));
        },
    };
}

beforeEach(() => {
    themes = [];
    rafs = [];
    log = [];
    rendererState.candidates = [];
    rendererState.init = () => Promise.resolve();
    rendererState.timestamps = false;
    mediaQuery = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
    container = {
        id: 'abyme-theme',
        children: [],
        dataset: { themeRegistryOwned: 'true' },
        classList: { add: vi.fn(), remove: vi.fn() },
        style: { removeProperty: vi.fn() },
        parentNode: { removeChild: vi.fn() },
        appendChild: vi.fn((canvas) => { container.children.push(canvas); canvas.parentNode = container; }),
        removeChild: vi.fn((canvas) => {
            container.children = container.children.filter((child) => child !== canvas);
            canvas.parentNode = null;
        }),
    };
    const windowListeners = new Map();
    vi.stubGlobal('window', {
        settings: {},
        location: { search: '?forceWebGL=1' },
        innerWidth: 1440,
        innerHeight: 900,
        devicePixelRatio: 1,
        matchMedia: vi.fn(() => mediaQuery),
        addEventListener: vi.fn((name, handler) => {
            if (!windowListeners.has(name)) windowListeners.set(name, new Set());
            windowListeners.get(name).add(handler);
        }),
        removeEventListener: vi.fn((name, handler) => windowListeners.get(name)?.delete(handler)),
        dispatch(name, event = {}) {
            [...(windowListeners.get(name) || [])].forEach((handler) => handler(event));
        },
    });
    vi.stubGlobal('document', {
        hidden: false,
        getElementById: (id) => (id === 'abyme-theme' ? container : null),
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    });
    vi.stubGlobal('navigator', { gpu: {} });
    vi.stubGlobal('requestAnimationFrame', (callback) => { rafs.push(callback); return rafs.length; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
    themes.forEach((theme) => theme.stop());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

describe('Abyme registration and static contract', () => {
    it('is registered as a heavy abstract theme whose id, folder, module and icon agree', () => {
        const meta = getThemeMeta('abyme');
        expect(meta).toMatchObject({
            id: 'abyme',
            displayName: 'Abyme',
            module: './abyme/abyme-theme.js',
            icon: './abyme/abyme-theme-icon.png',
            group: 'abstract',
            resourceProfile: 'heavy-gpu',
            performanceClass: 'heavy',
            startupEligible: false,
        });
        expect(THEME_REGISTRY.filter(({ id }) => id === 'abyme')).toHaveLength(1);
        expect(new AbymeTheme().name).toBe('abyme');
        expect(existsSync(path.join(ROOT, 'src/themes', meta.icon))).toBe(true);
        expect(existsSync(path.join(ROOT, 'public/assets/themes/abyme-theme-icon.png'))).toBe(true);
    });

    it('mounts into a bare static container with the stone\'s black behind it', () => {
        const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const mount = /<div id="abyme-theme" class="theme-container">([\s\S]*?)<\/div>/.exec(html);
        expect(mount).toBeTruthy();
        expect(mount[1]).not.toMatch(/<\w/);
        const css = readFileSync(path.join(ROOT, 'public/styles/main.css'), 'utf8');
        const rules = [...css.matchAll(/#abyme-theme[^{]*\{([^}]*)\}/g)].map((match) => match[1]);
        expect(rules).toHaveLength(1);
        expect(rules[0]).toMatch(/background:\s*#020203/);
        expect(rules[0]).toMatch(/overflow:\s*hidden/);
        expect(rules[0]).not.toMatch(/filter/);
    });

    it('keeps the static bans across the theme folder and its playground effect', () => {
        const files = readdirSync(THEME_DIR).filter((name) => name.endsWith('.js'))
            .map((name) => path.join(THEME_DIR, name));
        files.push(path.join(ROOT, 'src/playground/effects/abyme.effect.js'));
        expect(readdirSync(THEME_DIR).filter((name) => /\.(wgsl|glsl)$/.test(name))).toEqual([]);
        for (const file of files) {
            const source = readFileSync(file, 'utf8');
            const name = path.relative(ROOT, file);
            expect(source, name).not.toMatch(/from 'three'/);
            expect(source, name).not.toMatch(/new\s+\w*ShaderMaterial\(/);
            expect(source, name).not.toMatch(/new\s+\w*WebGLRenderer\(/);
            expect(source, name).not.toMatch(/\bmx_\w+\s*\(/);
            expect(source, name).not.toMatch(/['"`]\/(assets|textures|hdri)\//);
            expect(source, name).not.toMatch(/buildsPipelinesAsync/);
            expect(source, name).not.toMatch(/create(Render|Compute)Pipeline(Async)?\(/);
            expect(source, name).not.toMatch(/getContext\(/);
            expect(source, name).not.toMatch(/localStorage/);
            expect(source, name).not.toMatch(
                /EffectComposer|UnrealBloomPass|ShaderPass|RenderPass|compileComputeAsync/,
            );
            expect(source, name).not.toMatch(/TextureLoader|\bfetch\(/);
            expect(source, name).not.toMatch(
                /this\.(webgpuState|webglState|composer|visual|gameplayFx|reactionDirector|overlay)\s*=/,
            );
        }
        expect('buildsPipelinesAsync' in new AbymeTheme()).toBe(false);
    });

    it('imports only its own folder, the shared themes, the base theme and general modules', () => {
        const allowed = [
            /^\.\//, /^\.\.\/shared\//, /^\.\.\/(base-theme|theme-registry|theme-manager)\.js$/,
            /^\.\.\/\.\.\/(events|utils)\//, /^\.\.\/\.\.\/core\/combo-tracker\.js$/, /^three\/(webgpu|tsl)$/,
            /^three\/addons\//,
        ];
        for (const name of readdirSync(THEME_DIR).filter((file) => file.endsWith('.js'))) {
            const source = readFileSync(path.join(THEME_DIR, name), 'utf8');
            for (const [, from] of source.matchAll(/from\s+'([^']+)'/g)) {
                expect(allowed.some((rule) => rule.test(from)), `${name} imports ${from}`).toBe(true);
            }
        }
    });

    it('reads exactly Black Hole\'s flag set under its own prefix, each one catalogued', () => {
        const source = readFileSync(THEME_FILE, 'utf8');
        const flags = ['forceWebGL', 'abymeForceWebGL', 'abymeNoDrs', 'abymeNoDRS', 'abymeNoGpuDrs', 'themeValidation'];
        for (const flag of flags) expect(source).toContain(`'${flag}'`);
        const prefixed = [...new Set(source.match(/'abyme[A-Z]\w*'/g))].map((flag) => flag.slice(1, -1)).sort();
        expect(prefixed).toEqual(['abymeForceWebGL', 'abymeNoDRS', 'abymeNoDrs', 'abymeNoGpuDrs']);
        for (const flag of prefixed) {
            const entry = THEME_URL_PARAMETERS.find(({ name }) => name === flag);
            expect(entry, flag).toBeTruthy();
            expect(entry.sources).toContain('src/themes/abyme/abyme-theme.js');
        }
        const validation = THEME_URL_PARAMETERS.find(({ name }) => name === 'themeValidation');
        expect(validation.sources).toContain('src/themes/abyme/abyme-theme.js');
        expect(validation.scope).toContain('Abyme');
    });

    it('hands the board solid, fused pieces in the stone\'s seam colours', () => {
        const theme = new AbymeTheme();
        expect(theme.getTetrominoConfig()).toBe(ABYME_TETROMINOS);
        expect(ABYME_TETROMINOS.version).toBe(2);
        expect(ABYME_TETROMINOS.renderMode).toBe('solid');
        for (const key of ['I', 'O', 'T', 'S', 'Z', 'J', 'L', 'GARBAGE', 'CLEAN_GARBAGE']) {
            expect(ABYME_TETROMINOS.colors[key], key).toMatch(/^#[0-9A-F]{6}$/i);
        }
        expect(new Set(Object.values(ABYME_TETROMINOS.colors)).size).toBe(9);
        for (const effect of ['glowRadius', 'pulse', 'shimmer', 'trails']) {
            expect(ABYME_TETROMINOS.effects).not.toHaveProperty(effect);
        }
        expect(theme.usesMrtScenePass()).toBe(false);
        expect(theme.getWarmupRoots()).toEqual([]);
    });
});

describe('Abyme layout reader', () => {
    const rect = (left, top, width, height) => ({
        left, top, width, height, right: left + width, bottom: top + height,
    });

    it('reads the visible cards and the HUD as screen fractions, or null with no card on screen', () => {
        const win = {
            innerWidth: 1000,
            innerHeight: 500,
            getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
        };
        const card = { getBoundingClientRect: () => rect(400, 50, 200, 400) };
        const hidden = { getBoundingClientRect: () => rect(0, 0, 4, 4) };
        const hud = { getBoundingClientRect: () => rect(700, 100, 100, 300) };
        const doc = {
            querySelectorAll: (selector) => (selector === '.player-card[data-player]' ? [card, hidden] : []),
            querySelector: (selector) => (selector === '.single-player-stats-bar' ? hud : null),
        };
        const layout = readLayoutRects(doc, win);
        expect(layout).toEqual({
            cards: [{
                x0: 0.4, y0: 0.1, x1: 0.6, y1: 0.9,
            }],
            hud: {
                x0: 0.7, y0: 0.2, x1: 0.8, y1: 0.8,
            },
        });
        expect(calmRectsOf(layout)).toEqual([layout.cards[0], layout.hud]);
        expect(readLayoutRects({ querySelectorAll: () => [hidden], querySelector: () => null }, win)).toBeNull();
        expect(readLayoutRects(null, win)).toBeNull();
        expect(calmRectsOf(null)).toEqual([]);
    });

    it('calms at most four cards and the HUD (the post has five boxes)', () => {
        const win = { innerWidth: 1000, innerHeight: 500 };
        const cards = Array.from({ length: 6 }, (_, i) => ({
            getBoundingClientRect: () => rect(i * 150, 50, 140, 400),
        }));
        const hud = { getBoundingClientRect: () => rect(900, 50, 90, 100) };
        const layout = readLayoutRects({ querySelectorAll: () => cards, querySelector: () => hud }, win);
        expect(layout.cards).toHaveLength(4);
        expect(calmRectsOf(layout)).toHaveLength(5);
    });
});

describe('Abyme theme lifecycle', () => {
    it('starts on the node renderer, honours forceWebGL and adopts the static container', async () => {
        const theme = await started();
        expect(rendererState.candidates).toHaveLength(1);
        const [renderer] = rendererState.candidates;
        expect(renderer.options).toMatchObject({ forceWebGL: true, antialias: false, alpha: false });
        expect(renderer.setClearColor).toHaveBeenCalledWith(0x020203, 1);
        expect(renderer.toneMapping).toBe(THREE.NoToneMapping);
        expect(theme.usesNodeMaterials).toBe(true);
        expect(theme.isWebGPU).toBe(false);
        expect(theme.resourceProfile).toBe('heavy-gpu');
        expect(container.children).toEqual([renderer.domElement]);
        expect(theme.containers).toHaveLength(0);
        expect(theme.lifecycleState).toBe('running');
        expect(rafs).toHaveLength(1);
        expect(theme.world.prepareCamera).toHaveBeenCalledWith(1440 / 900);
        expect(theme.world.setViewport).toHaveBeenCalledWith(1280, 720);
        expect(theme.director.setViewport).toHaveBeenCalledWith(1440, 900);
        expect(theme.world.setLevel).toHaveBeenCalledWith(1, { silent: true });
        const ratio = theme.getEffectivePixelRatio(QUALITY_PRESETS.High.pixelRatio);
        expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(ratio);
    });

    it('honours its own WebGL2 flag', async () => {
        window.location.search = '?abymeForceWebGL=1';
        await started();
        expect(rendererState.candidates.map((renderer) => renderer.options.forceWebGL)).toEqual([true]);
    });

    it('prefers WebGPU and falls back to WebGL2 when it fails to initialise', async () => {
        window.location.search = '';
        rendererState.init = (renderer) => (renderer.options.forceWebGL
            ? Promise.resolve() : Promise.reject(new Error('no adapter')));
        const theme = await started();
        expect(rendererState.candidates.map((renderer) => renderer.options.forceWebGL)).toEqual([false, true]);
        expect(rendererState.candidates[0].dispose).toHaveBeenCalled();
        expect(theme.renderer).toBe(rendererState.candidates[1]);
    });

    it('goes straight to WebGL2 where there is no WebGPU', async () => {
        window.location.search = '';
        vi.stubGlobal('navigator', { gpu: undefined });
        const theme = await started();
        expect(rendererState.candidates.map((renderer) => renderer.options.forceWebGL)).toEqual([true]);
        expect(theme.isWebGPU).toBe(false);
    });

    it('retires a renderer whose initialisation outlives the start that asked for it', async () => {
        const gate = deferred();
        rendererState.init = () => gate.promise;
        const theme = createTheme();
        const pending = theme.start({ loadTheme: vi.fn() });
        await Promise.resolve();
        theme.stop();
        gate.resolve();
        await pending;
        expect(theme.renderer).toBeNull();
        expect(theme.world).toBeNull();
        expect(container.children).toHaveLength(0);
        expect(rendererState.candidates[0].dispose).toHaveBeenCalled();
    });

    it('runs a frame in order: cues, pointer, world, post, calm; and skips hidden frames', async () => {
        const theme = await started();
        log.length = 0;
        theme.post.render.mockClear();
        rafs.at(-1)(1000);
        rafs.at(-1)(1016);
        expect(theme.post.render).toHaveBeenCalled();
        expect(log.slice(0, 5)).toEqual([
            'director.flush', 'world.setPointer', 'world.update', 'post.update', 'post.setCalmRects',
        ]);
        expect(theme.director.flush).toHaveBeenLastCalledWith(theme.world);
        const [time, delta] = theme.world.update.mock.calls.at(-1);
        expect(time).toBeGreaterThanOrEqual(0);
        expect(delta).toBeLessThanOrEqual(0.05);
        expect(theme.post.update).toHaveBeenLastCalledWith(theme.world.postState);

        const frames = theme.world.update.mock.calls.length;
        document.hidden = true;
        rafs.at(-1)(1032);
        expect(theme.world.update).toHaveBeenCalledTimes(frames);
    });

    it('draws on when a staged cue throws in the world', async () => {
        const theme = await started();
        theme.director.flush.mockImplementation(() => { throw new Error('bad cue'); });
        theme.world.update.mockClear();
        expect(() => theme.update(0.016)).not.toThrow();
        expect(theme.world.update).toHaveBeenCalledTimes(1);
        expect(console.warn).toHaveBeenCalledWith('[Abyme] A gameplay cue failed.', expect.any(Error));
    });

    it('routes every gameplay event to the director', async () => {
        const theme = await started();
        const { director } = theme;
        const lock = {
            piece: {
                type: 'T', x: 3, y: 20, shape: [[1]], color: '#3ACBA9',
            },
        };
        eventBus.emit(EVENTS.HARD_DROP, { distance: 9 });
        eventBus.emit(EVENTS.PIECE_LOCK, lock);
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 2, clearedRows: [23, 22] });
        eventBus.emit(EVENTS.COMBO, { comboCount: 3 });
        eventBus.emit(EVENTS.TWIST, { lineCount: 2 });
        eventBus.emit(EVENTS.B2B, { active: true });
        eventBus.emit(EVENTS.PERFECT_CLEAR, { depth: 1 });
        eventBus.emit(EVENTS.LEVEL_UP, { level: 2 });
        expect(director.onHardDrop).toHaveBeenCalledWith({ distance: 9 });
        expect(director.onPieceLock).toHaveBeenCalledWith(lock, true);
        expect(director.onLineClear).toHaveBeenCalledWith({ lineCount: 2, clearedRows: [23, 22] });
        expect(director.onCascade).toHaveBeenCalledWith({ comboCount: 3 });
        expect(director.onTwist).toHaveBeenCalledTimes(1);
        expect(director.onBackToBack).toHaveBeenCalledWith({ active: true });
        expect(director.onPerfectClear).toHaveBeenCalledTimes(1);
        expect(director.onLevelUp).toHaveBeenCalledWith({ level: 2 }, false);
        expect(theme.level).toBe(2);
    });

    it('honours the effect settings: a quiet lock, or no reactions at all (the mood still moves)', async () => {
        const theme = await started();
        const { director } = theme;
        window.settings.pieceLockRipple = false;
        eventBus.emit(EVENTS.PIECE_LOCK, { piece: { x: 1 } });
        expect(director.onPieceLock).toHaveBeenLastCalledWith({ piece: { x: 1 } }, false);
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 1 });
        expect(director.onLineClear).toHaveBeenCalledTimes(1);

        window.settings.backgroundComboEffects = false;
        eventBus.emit(EVENTS.PIECE_LOCK, { piece: { x: 1 } });
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 4 });
        eventBus.emit(EVENTS.PERFECT_CLEAR, {});
        expect(director.onPieceLock).toHaveBeenCalledTimes(1);
        expect(director.onLineClear).toHaveBeenCalledTimes(1);
        expect(director.onPerfectClear).not.toHaveBeenCalled();
        eventBus.emit(EVENTS.LEVEL_UP, { level: 3 });
        expect(director.onLevelUp).toHaveBeenLastCalledWith({ level: 3 }, true);
        expect(theme.level).toBe(3);
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { settings: { backgroundComboEffects: false } });
        expect(director.calm).toHaveBeenCalled();
    });

    it('stops reacting while paused and after it has stopped', async () => {
        const theme = await started();
        const { director } = theme;
        theme.pause();
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 1 });
        expect(director.onLineClear).not.toHaveBeenCalled();
        theme.stop();
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 1 });
        eventBus.emit(EVENTS.LEVEL_UP, { level: 4 });
        expect(director.onLineClear).not.toHaveBeenCalled();
        expect(director.onLevelUp).not.toHaveBeenCalled();
    });

    it('starts a run afresh, keeps Infinity\'s board, and steps back a scale on game over', async () => {
        const manager = modeManager();
        window.serenityBlocks = { gameModeManager: manager };
        const theme = await started();
        const { director, world } = theme;
        manager.emit('modeStarted', { modeId: 'single' });
        expect(director.reset).toHaveBeenCalledTimes(1);
        expect(world.resetBoard).toHaveBeenCalledTimes(1);
        manager.emit('modeStarted', { modeId: 'infinity' });
        expect(director.reset).toHaveBeenCalledTimes(2);
        expect(world.resetBoard).toHaveBeenCalledTimes(1);
        window.dispatch('gameOver');
        expect(director.calm).toHaveBeenCalledTimes(1);
        expect(world.gameOver).toHaveBeenCalledTimes(1);
        manager.emit('modeStopped', { modeId: 'single' });
        expect(director.calm).toHaveBeenCalledTimes(2);
        // Without reactions a game over still ends the chains, but the world holds still.
        window.settings.backgroundComboEffects = false;
        window.dispatch('gameOver');
        expect(director.calm).toHaveBeenCalledTimes(3);
        expect(world.gameOver).toHaveBeenCalledTimes(1);
        theme.stop();
        manager.emit('modeStarted', { modeId: 'single' });
        expect(director.reset).toHaveBeenCalledTimes(2);
    });

    it.each(['single', 'local-multiplayer', 'online-multiplayer', 'odyssey', 'stillfall'])(
        'empties the carved board when a %s run starts',
        async (modeId) => {
            const manager = modeManager();
            window.serenityBlocks = { gameModeManager: manager };
            const theme = await started();
            manager.emit('modeStarted', { modeId });
            expect(theme.director.reset).toHaveBeenCalledTimes(1);
            expect(theme.world.resetBoard).toHaveBeenCalledTimes(1);
            expect(theme.world.restoreAncient).not.toHaveBeenCalled();
        },
    );

    it('brings the old stack back for meditation; Infinity and unknown modes keep the board', async () => {
        const manager = modeManager();
        window.serenityBlocks = { gameModeManager: manager };
        const theme = await started();
        const { director, world } = theme;
        manager.emit('modeStarted', { modeId: 'serenity' });
        expect(director.reset).toHaveBeenCalledTimes(1);
        expect(world.restoreAncient).toHaveBeenCalledTimes(1);
        expect(world.resetBoard).not.toHaveBeenCalled();
        for (const modeId of ['infinity', 'a-mode-yet-to-come', undefined]) {
            manager.emit('modeStarted', modeId ? { modeId } : {});
        }
        expect(director.reset).toHaveBeenCalledTimes(4);
        expect(world.restoreAncient).toHaveBeenCalledTimes(1);
        expect(world.resetBoard).not.toHaveBeenCalled();
    });

    it('follows reduced motion, reads the layout on frame time and eases the calm boxes in and out', async () => {
        mediaQuery.matches = true;
        const theme = await started();
        expect(theme.world.setReducedMotion).toHaveBeenLastCalledWith(true);
        expect(mediaQuery.addEventListener).toHaveBeenCalledWith('change', expect.any(Function), undefined);

        const card = {
            getBoundingClientRect: () => ({
                left: 576, right: 864, top: 90, bottom: 810, width: 288, height: 720,
            }),
        };
        document.querySelectorAll = () => [card];
        theme.scheduleLayoutReads();
        theme.update(0.016);
        const cardRect = {
            x0: 0.4, y0: 0.1, x1: 0.6, y1: 0.9,
        };
        expect(theme.world.setLayout).toHaveBeenLastCalledWith({ cards: [cardRect], hud: null });
        const [rects, rising] = theme.post.setCalmRects.mock.calls.at(-1);
        expect(rects).toEqual([cardRect]);
        expect(rising).toBeGreaterThan(0);
        expect(rising).toBeLessThan(1);
        for (let i = 0; i < 200; i += 1) theme.update(0.05);
        expect(theme.post.setCalmRects.mock.calls.at(-1)[1]).toBe(1);

        // The board goes away: the boxes stay while the calm fades.
        document.querySelectorAll = () => [];
        theme.scheduleLayoutReads();
        theme.update(0.016);
        expect(theme.world.setLayout).toHaveBeenLastCalledWith(null);
        for (let i = 0; i < 200; i += 1) theme.update(0.05);
        expect(theme.post.setCalmRects.mock.calls.at(-1)).toEqual([[cardRect], 0]);
    });

    it('rebuilds on a real tier change only, and carries the level into the rebuild', async () => {
        const theme = await started();
        eventBus.emit(EVENTS.LEVEL_UP, { level: 5 });
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { settings: { effectQuality: 'High' } });
        await Promise.resolve();
        expect(rendererState.candidates).toHaveLength(1);

        eventBus.emit(EVENTS.SETTINGS_CHANGED, { type: 'effectQuality', value: 'Minimum' });
        await vi.waitFor(() => expect(rendererState.candidates).toHaveLength(2));
        await vi.waitFor(() => expect(theme.lifecycleState).toBe('running'));
        expect(theme.quality).toBe('Minimal');
        expect(theme.qualityPreset).toBe(QUALITY_PRESETS.Minimal);
        expect(rendererState.candidates[0].dispose).toHaveBeenCalled();
        expect(container.children).toEqual([rendererState.candidates[1].domElement]);
        expect(theme.world.setLevel).toHaveBeenCalledWith(5, { silent: true });
        expect(theme.director.level).toBe(5);
    });

    it('leaves its canvas alone on a save that keeps the pixel ratio', async () => {
        const theme = await started();
        const [renderer] = rendererState.candidates;
        const calls = renderer.setSize.mock.calls.length;
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { settings: { effectQuality: 'High', renderScale: 1 } });
        await Promise.resolve();
        expect(renderer.setSize).toHaveBeenCalledTimes(calls);
        vi.spyOn(theme, 'getEffectivePixelRatio').mockReturnValue(0.5);
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { type: 'renderScale', value: 0.5 });
        await Promise.resolve();
        expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(theme.getPixelRatio());
        expect(renderer.setSize).toHaveBeenCalledTimes(calls + 1);
    });

    it('resizes once per real change, at the tier pixel ratio', async () => {
        const theme = await started();
        const [renderer] = rendererState.candidates;
        const calls = renderer.setSize.mock.calls.length;
        theme.resize(1440, 900);
        expect(renderer.setSize).toHaveBeenCalledTimes(calls);
        theme.resize(390, 844);
        expect(renderer.setSize).toHaveBeenLastCalledWith(390, 844);
        expect(theme.world.prepareCamera).toHaveBeenLastCalledWith(390 / 844);
        expect(theme.post.setSize).toHaveBeenLastCalledWith(390, 844);
        expect(theme.director.setViewport).toHaveBeenLastCalledWith(390, 844);
        theme.resize(390, 844);
        expect(renderer.setSize).toHaveBeenCalledTimes(calls + 1);
        theme.resize(0, NaN);
        expect(renderer.setSize).toHaveBeenLastCalledWith(1440, 900);
    });

    it('releases everything on stop and survives repeated teardown', async () => {
        const theme = await started();
        const { world, post } = theme;
        const [renderer] = rendererState.candidates;
        theme.stop();
        theme.stop();
        theme.dispose();
        expect(world.dispose).toHaveBeenCalledTimes(1);
        expect(post.dispose).toHaveBeenCalledTimes(1);
        expect(renderer.dispose).toHaveBeenCalledTimes(1);
        expect(container.children).toHaveLength(0);
        expect(theme.world).toBeNull();
        expect(theme.director).toBeNull();
        expect(theme.renderer).toBeNull();
        expect(theme.eventUnsubscribers).toHaveLength(0);
    });

    it('removes the renderer\'s resilience hooks before disposing the renderer', async () => {
        const theme = await started();
        const order = [];
        vi.spyOn(theme, 'removeRendererResilience').mockImplementation(() => order.push('resilience'));
        const dispose = theme.disposeRenderer.bind(theme);
        vi.spyOn(theme, 'disposeRenderer').mockImplementation((...args) => {
            order.push('renderer');
            return dispose(...args);
        });
        theme.stop();
        expect(order.indexOf('resilience')).toBeLessThan(order.indexOf('renderer'));
    });

    it('chains terminal cleanup through dispose to BaseTheme exactly once', async () => {
        const theme = await started();
        const base = vi.spyOn(BaseTheme.prototype, 'cleanup');
        const dispose = vi.spyOn(theme, 'dispose');
        theme.cleanup();
        theme.cleanup();
        expect(dispose).toHaveBeenCalledTimes(1);
        expect(base).toHaveBeenCalledTimes(1);
        expect(theme.cleanupComplete).toBe(true);
        await expect(theme.start({ loadTheme: vi.fn() })).rejects.toThrow(/terminal cleanup/);
    });

    it('exposes itself for validation only when asked', async () => {
        const theme = await started();
        expect(window.__ABYME_THEME__).toBeUndefined();
        theme.stop();
        window.location.search = '?forceWebGL=1&themeValidation=1';
        const watched = await started();
        expect(window.__ABYME_THEME__).toBe(watched);
        watched.stop();
        expect(window.__ABYME_THEME__).toBeUndefined();
    });

    it('selects the cheapest tier for the legacy label and exposes the tier table', () => {
        const theme = createTheme();
        window.settings.effectQuality = 'Minimum';
        expect(theme.getGraphicsQuality()).toBe('Minimal');
        window.settings.effectQuality = undefined;
        window.settings.graphicsQuality = 'ultra';
        expect(theme.getGraphicsQuality()).toBe('Ultra');
        expect(theme.qualityPresets).toBe(QUALITY_PRESETS);
        expect(Object.keys(QUALITY_PRESETS)).toEqual(expect.arrayContaining(QUALITY_NAMES));
        for (const name of QUALITY_NAMES) {
            expect(QUALITY_PRESETS[name].pixelRatio, name).toBeGreaterThan(0);
            expect(QUALITY_PRESETS[name].minScale, name).toBeGreaterThan(0);
        }
    });
});

describe('Abyme dynamic resolution wiring', () => {
    it('applies a new render scale as a pixel ratio without re-reading the layout', async () => {
        const theme = await started();
        const [renderer] = rendererState.candidates;
        const base = theme.getEffectivePixelRatio(QUALITY_PRESETS.High.pixelRatio);
        theme.layoutReads = [];
        vi.spyOn(theme.resolution, 'update').mockImplementation(() => {
            theme.resolution.scale = 0.8;
            return true;
        });
        theme.update(0.016);
        expect(renderer.setPixelRatio).toHaveBeenLastCalledWith(Math.round(base * 0.8 * 100) / 100);
        expect(theme.world.setViewport).toHaveBeenCalledTimes(2);
        expect(theme.layoutReads).toHaveLength(0);
    });

    it.each(['abymeNoDrs', 'abymeNoDRS'])('is held to the tier\'s floor, and %s switches it off', async (flag) => {
        // The real build (its world and post are node graphs, never compiled).
        const real = async () => {
            const theme = new AbymeTheme();
            themes.push(theme);
            vi.spyOn(theme, 'setupGpuResilience').mockImplementation(() => {});
            await theme.start({ loadTheme: vi.fn() });
            return theme;
        };
        const on = await real();
        expect(on.resolution.enabled).toBe(true);
        expect(on.resolution.minScale).toBe(QUALITY_PRESETS.High.minScale);
        on.stop();
        window.location.search = `?forceWebGL=1&${flag}=1`;
        const off = await real();
        expect(off.resolution.enabled).toBe(false);
    });

    it('reads load from the browser\'s frame cadence, not from the frames it chose to draw', async () => {
        const theme = await started();
        const update = vi.spyOn(theme.resolution, 'update').mockReturnValue(false);
        const draws = [false, false, true];
        vi.spyOn(theme, 'shouldRenderFrame').mockImplementation(() => draws.shift() ?? true);
        theme.framesSinceDraw = 0;
        rafs.at(-1)(1000);
        rafs.at(-1)(1007);
        expect(update).not.toHaveBeenCalled();
        rafs.at(-1)(1014);
        const [delta, , cadence] = update.mock.calls.at(-1);
        expect(cadence).toBeCloseTo(delta / 3, 9);
        document.hidden = true;
        rafs.at(-1)(1028);
        expect(theme.framesSinceDraw).toBe(0);
    });

    it('holds the frame-rate target to what the display can show', async () => {
        const theme = await started();
        window.settings.targetFrameRate = 120;
        window.serenityBlocks = { frameRateController: { monitorRefreshRate: 50 } };
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { settings: { targetFrameRate: 120 } });
        expect(theme.resolution.targetMs).toBeCloseTo(1000 / 50, 6);
        window.serenityBlocks = undefined;
        window.settings.targetFrameRate = undefined;
        eventBus.emit(EVENTS.SETTINGS_CHANGED, { settings: {} });
        expect(theme.resolution.targetMs).toBeCloseTo(1000 / 60, 6);
    });

    it('samples GPU render time only where the backend reports it, and never after teardown', async () => {
        const theme = await started();
        expect(theme.gpuTiming.enabled).toBe(false);
        theme.sampleGpuTiming();
        expect(rendererState.candidates[0].resolveTimestampsAsync).not.toHaveBeenCalled();

        window.location.search = '';
        rendererState.timestamps = true;
        const native = await started();
        const renderer = rendererState.candidates.at(-1);
        expect(native.isWebGPU).toBe(true);
        expect(native.gpuTiming.enabled).toBe(true);
        const query = deferred();
        renderer.resolveTimestampsAsync.mockImplementation(() => query.promise);
        native.time = 1;
        native.sampleGpuTiming();
        native.sampleGpuTiming();
        expect(renderer.resolveTimestampsAsync).toHaveBeenCalledTimes(1);
        const { resolution } = native;
        native.stop();
        expect(renderer.backend.trackTimestamp).toBe(false);
        query.resolve(12);
        await query.promise;
        await Promise.resolve();
        expect(resolution.gpu.valid).toBe(false);
    });

    it('lets abymeNoGpuDrs keep GPU timing off', async () => {
        window.location.search = '?abymeNoGpuDrs=1';
        rendererState.timestamps = true;
        const theme = await started();
        expect(theme.isWebGPU).toBe(true);
        expect(theme.gpuTiming.enabled).toBe(false);
    });
});

// No GPU is needed: the node graphs are built, never compiled (the pipeline is a double).
describe('Abyme with its real world, post and director', () => {
    it.each(QUALITY_NAMES)('takes a %s start, a game\'s events through the bus and a teardown', async (quality) => {
        window.settings.effectQuality = quality;
        const theme = new AbymeTheme();
        themes.push(theme);
        vi.spyOn(theme, 'setupGpuResilience').mockImplementation(() => {});
        await theme.start({ loadTheme: vi.fn() });
        const { world, post, director } = theme;
        expect(theme.quality).toBe(quality);
        expect(world.preset).toBe(QUALITY_PRESETS[quality]);
        const materials = [];
        theme.scene.traverse((object) => { if (object.material) materials.push(object.material); });
        expect(materials.length).toBeGreaterThan(0);
        expect(materials.every((material) => material.isNodeMaterial && !material.isShaderMaterial)).toBe(true);
        const children = theme.scene.children.length;

        // A hard-dropped I that fills the floor row's last four cells, clearing it; then a quad.
        const lock = (x, y, type) => ({
            piece: {
                type, shape: type === 'I' ? [[1, 1, 1, 1]] : [[1, 1], [1, 1]], x, y,
            },
        });
        eventBus.emit(EVENTS.HARD_DROP, { distance: 12 });
        eventBus.emit(EVENTS.PIECE_LOCK, lock(0, 23, 'I'));
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 1, clearedRows: [23], cascadeCount: 1 });
        rafs.at(-1)(1000);
        rafs.at(-1)(1016);
        expect(world.getDiagnostics().history).toBe(2);
        expect(world.comboCount).toBe(1);

        eventBus.emit(EVENTS.PIECE_LOCK, lock(4, 20, 'I'));
        eventBus.emit(EVENTS.LINE_CLEAR, { lineCount: 4, clearedRows: [20, 21, 22, 23], cascadeCount: 1 });
        eventBus.emit(EVENTS.B2B, { active: true });
        eventBus.emit(EVENTS.LEVEL_UP, { level: 2 });
        rafs.at(-1)(1032);
        expect(world.getDiagnostics().plunges).toBe(1);
        expect(world.comboCount).toBe(2);
        expect(world.gameLevel).toBe(2);
        expect(director.getDiagnostics()).toMatchObject({ mapped: true, owner: 0, combo: 2 });

        // A breaking lock tells the world on that lock.
        eventBus.emit(EVENTS.PIECE_LOCK, lock(0, 22, 'O'));
        rafs.at(-1)(1048);
        expect(world.comboCount).toBe(0);
        for (let t = 1064; t < 1400; t += 16) rafs.at(-1)(t);
        expect(theme.scene.children.length).toBe(children);
        const state = world.getPostState();
        for (const value of [state.flash, state.rush, state.exposure]) expect(Number.isFinite(value)).toBe(true);
        expect(post.getDiagnostics().disabled).toBe(QUALITY_PRESETS[quality].post !== true);

        theme.stop();
        expect(theme.world).toBeNull();
        expect(container.children).toHaveLength(0);
    });
});
