import { createRequire } from 'node:module';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { createBackgroundScene } from '../../src/rendering/phaser/background-scene.js';

const EventEmitter = createRequire(import.meta.url)('../../node_modules/phaser/src/events/EventEmitter.js');
const BackgroundScene = createBackgroundScene({ Scene: class {} });

function renderer() {
    return {
        enableExternalRenderLoop: vi.fn(),
        setEffectQuality: vi.fn(),
        renderFrame: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
        cleanup: vi.fn(),
    };
}

describe('Phaser background loop lifetime', () => {
    let scene;
    beforeEach(() => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        scene = new BackgroundScene();
        scene.events = new EventEmitter();
    });
    afterEach(() => vi.restoreAllMocks());

    it('releases each stopped run without stacking destroy callbacks or disposing shared resources', () => {
        const shared = renderer();
        const sibling = vi.fn();
        scene.events.on('destroy', sibling);
        for (let restart = 0; restart < 200; restart += 1) {
            scene.init({ webglRenderer: shared, themeManager: {}, targetFrameRate: 0 });
            scene.create();
            scene.update(0, 4);
            scene.events.emit('shutdown');
        }
        expect(scene.events.listenerCount('destroy')).toBe(1);
        expect(scene.events.listenerCount('shutdown')).toBe(0);
        expect(shared.start).toHaveBeenCalledTimes(200);
        expect(shared.stop).toHaveBeenCalledTimes(200);
        expect(shared.enableExternalRenderLoop).toHaveBeenLastCalledWith(false);
        expect(scene.webglRenderer).toBeNull();
        expect(scene.themeManager).toBeNull();
        scene.update(0, 4);
        expect(shared.renderFrame).toHaveBeenCalledTimes(200);
        scene.events.emit('destroy');
        expect(sibling).toHaveBeenCalledOnce();
        expect(shared.stop).toHaveBeenCalledTimes(200);
        expect(shared.cleanup).not.toHaveBeenCalled();
    });

    it('releases the previous driver and ignores a detached callback after restart', () => {
        const previous = renderer();
        scene.init({ webglRenderer: previous });
        scene.create();
        const [late] = scene.events.listeners('destroy');
        scene.events.emit('shutdown');
        const next = renderer();
        scene.init({ webglRenderer: next, targetFrameRate: 60 });
        scene.create();
        late();
        expect(previous.stop).toHaveBeenCalledOnce();
        expect(next.stop).not.toHaveBeenCalled();
        scene.update(0, 10);
        expect(next.renderFrame).not.toHaveBeenCalled();
        scene.update(10, 10);
        expect(next.renderFrame).toHaveBeenCalledOnce();
        scene.events.emit('destroy');
        expect(next.stop).toHaveBeenCalledOnce();
        expect(scene.events.listenerCount('shutdown')).toBe(0);
    });

    it('undoes a failed start so the scene cannot keep drawing the broken driver', () => {
        const shared = renderer();
        shared.start.mockImplementationOnce(() => { throw new Error('device lost'); });
        scene.init({ webglRenderer: shared, targetFrameRate: 0 });
        scene.create();
        scene.update(0, 20);
        expect(shared.renderFrame).not.toHaveBeenCalled();
        expect(shared.stop).toHaveBeenCalledOnce();
        expect(shared.enableExternalRenderLoop).toHaveBeenLastCalledWith(false);
        expect(scene.events.listenerCount('destroy')).toBe(0);
        expect(scene.events.listenerCount('shutdown')).toBe(0);
        scene.init({ webglRenderer: shared, effectQuality: 'High', targetFrameRate: 0 });
        scene.create();
        scene.update(0, 20);
        expect(shared.setEffectQuality).toHaveBeenLastCalledWith('High');
        expect(shared.renderFrame).toHaveBeenCalledOnce();
        scene.events.emit('destroy');
    });
});
