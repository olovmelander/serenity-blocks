import { EventEmitter } from 'node:events';
import {
    BoxGeometry, Mesh, MeshBasicMaterial, Scene, Texture,
} from 'three';
import {
    afterEach, expect, it, vi,
} from 'vitest';
import { SoundManager } from '../../src/audio/sound-manager.js';
import { createBackgroundScene } from '../../src/rendering/phaser/background-scene.js';
import { BaseTheme } from '../../src/themes/base-theme.js';

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

it('balances shared mesh resources and scene subscriptions across 1,000 starts', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    const listeners = new Set();
    vi.stubGlobal('document', {
        hidden: false,
        getElementById: () => null,
        querySelectorAll: () => [],
        addEventListener: (_, listener) => listeners.add(listener),
        removeEventListener: (_, listener) => listeners.delete(listener),
    });

    // Exercise the Phaser scene lifecycle and real Three disposal events.
    // The driver and the owned renderer are stubs. No graphics device is needed.
    const Background = createBackgroundScene({ Scene: class {} });
    const background = new Background();
    background.events = new EventEmitter();
    const counts = {
        scene: 0, texture: 0, material: 0, geometry: 0, renderer: 0, unsubscribe: 0, start: 0, stop: 0,
    };
    const driver = {
        loadTheme() {},
        enableExternalRenderLoop() {},
        setEffectQuality() {},
        renderFrame() {},
        start() { counts.start++; },
        stop() { counts.stop++; },
    };
    class OwnedScene extends BaseTheme {
        constructor() {
            super('serenity-warp');
            this.resourceProfile = 'heavy-gpu';
            this.eventUnsubscribers = [];
        }

        async createScene() {
            counts.scene++;
            this.renderer = { dispose() { counts.renderer++; } };
            this.scene = new Scene();
            const texture = new Texture();
            const material = new MeshBasicMaterial({ map: texture });
            const geometry = new BoxGeometry();
            for (const [kind, resource] of Object.entries({ texture, material, geometry })) {
                resource.addEventListener('dispose', () => { counts[kind]++; });
            }
            this.scene.add(new Mesh(geometry, material), new Mesh(geometry, material));
            this.registerTimeout(() => {}, 999);
            this.registerInterval(() => {}, 999);
            this.registerEventListener(document, 'visibilitychange', () => {});
            this.eventUnsubscribers.push(() => { counts.unsubscribe++; });
        }
    }

    const themes = [new OwnedScene(), new OwnedScene()];
    for (let i = 0; i < 1000; i++) {
        const theme = themes[i % 2];
        background.init({ webglRenderer: driver, themeManager: {}, targetFrameRate: 0 });
        background.create();
        await theme.start(driver, {});
        background.update(0, 4);
        theme.stop();
        background.events.emit('shutdown');
        expect(background.events.listenerCount('destroy')).toBe(0);
        expect(background.events.listenerCount('shutdown')).toBe(0);
        expect(listeners.size).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    }
    for (const theme of themes) theme.cleanup();
    for (const [kind, count] of Object.entries(counts)) expect(count, kind).toBe(1000);
});

it('leaves no voices or connected nodes across 2,000 interrupted audio starts', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('window', { location: { search: '' } });
    const manager = new SoundManager();
    const bus = {};
    manager.getToneDestination = () => bus;
    let created = 0;
    let disconnected = 0;
    const node = () => {
        created++;
        return { connect() {}, disconnect() { disconnected++; } };
    };
    manager.audioContext = {
        createGain: () => ({ ...node(), gain: {} }),
        createBufferSource: () => ({
            ...node(),
            start() { throw new Error('interrupted'); },
            stop() {},
        }),
    };
    for (let i = 0; i < 2000; i++) manager.startOneShotBuffer({});
    expect(manager.activeAudioVoices.size).toBe(0);
    expect(created).toBe(4000);
    expect(disconnected).toBe(created);
});
