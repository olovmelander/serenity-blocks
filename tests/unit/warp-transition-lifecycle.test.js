import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { WarpTransitionRenderer } from '../../src/rendering/transitions/WarpTransitionRenderer.js';

vi.mock('three', async (importOriginal) => {
    const three = await importOriginal();
    class Renderer {
        constructor() {
            this.domElement = {};
            this.render = vi.fn();
            this.dispose = vi.fn();
            this.setPixelRatio = vi.fn();
            this.setSize = vi.fn();
            this.setClearColor = vi.fn();
        }
    }
    return { ...three, WebGLRenderer: Renderer };
});

describe('classic WebGL portal ownership', () => {
    let portal;
    let frames;

    beforeEach(() => {
        let nextFrame = 0;
        frames = new Map();
        vi.stubGlobal('requestAnimationFrame', (callback) => {
            const id = nextFrame++;
            frames.set(id, callback);
            return id;
        });
        vi.stubGlobal('cancelAnimationFrame', (id) => frames.delete(id));
        vi.stubGlobal('window', {
            innerWidth: 480,
            innerHeight: 300,
            devicePixelRatio: 1,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        });
        vi.stubGlobal('document', {
            body: { appendChild: vi.fn() },
            createElement: () => ({ style: {}, appendChild: vi.fn() }),
        });
        portal = new WarpTransitionRenderer();
        portal.init();
    });

    afterEach(() => {
        portal.dispose();
        vi.unstubAllGlobals();
    });

    it.each(['play', 'playProfile'])('finishes the old call before starting a replacement via %s', async (method) => {
        const first = vi.fn();
        const second = vi.fn();
        portal.play().then(first);
        expect(frames.size).toBe(1);
        portal[method]().then(second);
        await Promise.resolve();
        expect(first).toHaveBeenCalledOnce();
        expect(second).not.toHaveBeenCalled();
        expect(frames.size).toBe(1);
        portal.stop();
        await Promise.resolve();
        expect(frames.size).toBe(0);
        expect(second).toHaveBeenCalledOnce();
    });

    it('does not let a late shader compile reset an active transition', async () => {
        const ready = Promise.withResolvers();
        portal.renderer.compileAsync = () => ready.promise;
        const warming = portal.prewarmAsync();
        const flight = portal.play();
        const { render } = portal.renderer;
        ready.resolve();
        await warming;
        expect(render).toHaveBeenCalledOnce();
        portal.stop();
        await flight;
    });

    it('does not prime a different renderer after a dispose and reinit', async () => {
        const ready = Promise.withResolvers();
        portal.renderer.compileAsync = () => ready.promise;
        const warming = portal.prewarmAsync();
        portal.dispose();
        portal.init();
        ready.resolve();
        await warming;
        expect(portal.renderer.render).not.toHaveBeenCalled();
        await portal.prewarmAsync();
        expect(portal.renderer.render).toHaveBeenCalledOnce();
    });

    it('retires its five meshes once and releases the loop even when the frame id is zero', async () => {
        const { scene, renderer } = portal;
        const disposed = [];
        for (const mesh of scene.children) {
            mesh.geometry.addEventListener('dispose', () => disposed.push(mesh.geometry));
            mesh.material.addEventListener('dispose', () => disposed.push(mesh.material));
        }
        const playing = portal.playProfile({ compositor: {} });
        portal.dispose();
        portal.dispose();
        await playing;
        expect(frames.size).toBe(0);
        expect(renderer.dispose).toHaveBeenCalledOnce();
        expect(disposed).toHaveLength(10);
        expect(new Set(disposed).size).toBe(10);
        expect(scene.children).toHaveLength(0);
        expect(portal.externalCompositor).toBeNull();
        expect(portal.starTrails).toBeNull();
        expect(portal.irisVignette).toBeNull();
    });
});
