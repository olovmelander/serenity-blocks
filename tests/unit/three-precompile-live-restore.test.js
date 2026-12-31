import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Renderer from 'three/src/renderers/common/Renderer.js';
import { watchCompileDrain } from '../../src/rendering/three-precompile-live-restore.js';
import { compileGroupUnderLiveLoop } from '../../src/rendering/odyssey/warmup/post-target-compile.js';

function bareRenderer() {
    return Object.assign(Object.create(Renderer.prototype), {
        _renderTarget: null,
        _activeCubeFace: 0,
        _activeMipmapLevel: 0,
        _mrt: null,
        _callDepth: -1,
        _currentRenderContext: 'live',
        _precompilationState: null,
        _compilationPromises: null,
        _nodes: { nodeFrame: { renderId: 7 } },
    });
}

// Drive the real r188 queue and state stack. Only the scene traversal and GPU work are omitted.
function launch(r, count = 1, { framebuffer = null, compute = false } = {}) {
    const queue = [];
    r._beginPreCompile(r._getPrecompilationState());
    try {
        if (framebuffer) r.setRenderTarget(framebuffer);
        Object.assign(r, { _compilationPromises: queue, _currentRenderContext: 'compile' });
        for (let i = 0; i < count; i++) {
            const material = { side: 0 };
            r._createObjectPipeline({ i }, material, null, null, null, null, null, 'default');
            material.side = 2;
        }
        if (compute) queue.push({ computeNodes: [] });
    } finally {
        r._finishPreCompile();
    }
    return queue;
}

function drain(r, item, build = () => {}) {
    Object.assign(item.precompilationState, { item });
    r._beginPreCompile(item.precompilationState);
    try {
        expect(item.material.side).toBe(0);
        build();
    } finally {
        r._finishPreCompile();
    }
    expect(item.material.side).toBe(2);
}

describe('r188 restores live bindings natively', () => {
    it.each(['src/renderers/common/Renderer.js', 'build/three.webgpu.js'])('finishes every item before yielding in %s', (file) => {
        const source = readFileSync(new URL(`../../node_modules/three/${file}`, import.meta.url), 'utf8');
        const start = source.indexOf('async compileAsync( scene, camera, targetScene = null, onProgress = null ) {');
        expect(start).toBeGreaterThan(-1);
        const body = source.slice(start, source.indexOf('async compileComputeAsync(', start));
        expect(body).toMatch(/onProgress = null \) \{\s*if \( this\._isDeviceLost === true \) return;\s*const precompilationState = this\._getPrecompilationState\(\);/);
        expect(body).toMatch(/this\._compilationPromises = compilationPromises;[\s\S]*?finally \{\s*this\._finishPreCompile\(\);[\s\S]*for \( const item of compilationPromises \)/);
        const build = body.match(/itemPrecompilationState\.item = item;\s*this\._beginPreCompile\( itemPrecompilationState \);\s*try \{([\s\S]*?)\} finally \{\s*this\._finishPreCompile\(\);/);
        expect(build?.[1]).toContain('this._pipelines.getForRender( renderObject, pipelinePromises );');
        expect(build[1]).not.toMatch(/\bawait\b/);
        expect(body).toContain('if ( scheduler.needsYield() ) await scheduler.yield();');
        expect(body).toContain('await Promise.all( compilingPipelines );');
    });

    it('keeps the live cube face, mip and MRT visible between Odyssey builds', async () => {
        const r = bareRenderer();
        const live = { name: 'live' };
        const liveMrt = {};
        const post = { scenePass: { renderTarget: { name: 'post' }, getMRT: () => 'post-mrt' } };
        r.setRenderTarget(live, 3, 2);
        r.setMRT(liveMrt);
        const binding = () => [r.getRenderTarget(), r.getActiveCubeFace(), r.getActiveMipmapLevel(), r.getMRT()];
        const snapshots = [];
        r.compileAsync = async () => {
            const [a, b] = launch(r, 2);
            drain(r, a, () => snapshots.push(binding()));
            await Promise.resolve();
            snapshots.push(binding());
            r.setRenderTarget(null);
            r.setMRT(null);
            drain(r, b, () => snapshots.push(binding()));
            snapshots.push(binding());
        };

        const done = compileGroupUnderLiveLoop(r, post, {}, {}, {});
        const waiting = binding();
        await done;
        const pass = [post.scenePass.renderTarget, 0, 0, 'post-mrt'];
        expect(waiting).toEqual([live, 3, 2, liveMrt]);
        expect(snapshots).toEqual([pass, [live, 3, 2, liveMrt], pass, [null, 0, 0, null]]);
        expect(binding()).toEqual([null, 0, 0, null]);
        expect(Object.hasOwn(r, 'render')).toBe(false);
    });

    it('releases the atlas and MRT even for the first item, then builds against them after a yield', () => {
        const r = bareRenderer();
        const atlas = {};
        const mrt = {};
        r.setRenderTarget(atlas);
        r.setMRT(mrt);
        const [first, second] = launch(r, 2);
        drain(r, first);
        expect(r.getRenderTarget()).toBe(atlas);
        expect(r.getMRT()).toBe(mrt);
        r.setRenderTarget(null);
        r.setMRT(null);
        drain(r, second, () => {
            expect(r.getRenderTarget()).toBe(atlas);
            expect(r.getMRT()).toBe(mrt);
        });
        expect(r.getRenderTarget()).toBeNull();
        expect(r.getMRT()).toBeNull();
    });

    it('restores a held cube face and mip, then a different live face and mip', () => {
        const r = bareRenderer();
        const cube = {};
        r.setRenderTarget(cube, 3, 2);
        const [item] = launch(r);
        drain(r, item);
        expect([r.getRenderTarget(), r.getActiveCubeFace(), r.getActiveMipmapLevel()]).toEqual([cube, 3, 2]);
        r.setRenderTarget(cube, 5, 1);
        drain(r, item, () => expect(r.getActiveCubeFace()).toBe(3));
        expect([r.getActiveCubeFace(), r.getActiveMipmapLevel()]).toEqual([5, 1]);
    });

    it('releases a temporary framebuffer even on a failed build', () => {
        const r = bareRenderer();
        const framebuffer = {};
        const [item] = launch(r, 1, { framebuffer });
        expect(r.getRenderTarget()).toBeNull();
        expect(() => drain(r, item, () => {
            expect(r.getRenderTarget()).toBe(framebuffer);
            throw new Error('failed build');
        })).toThrow('failed build');
        expect(r.getRenderTarget()).toBeNull();
        expect(item.material.side).toBe(2);
    });

    it('preserves the outer item, node frame and context across nested builds', () => {
        const r = bareRenderer();
        const [outer] = launch(r);
        drain(r, outer, () => {
            const [inner] = launch(r);
            drain(r, inner, () => { r._nodes.nodeFrame.renderId = 12; });
            expect(r._precompilationState.item).toBe(outer);
            expect(r._currentRenderContext).toBe('compile');
            expect(r._nodes.nodeFrame.renderId).toBe(7);
        });
        expect(r._precompilationState).toBeNull();
        expect(r._currentRenderContext).toBe('live');
        expect(r._callDepth).toBe(-1);
    });
});

describe('watchCompileDrain', () => {
    it('observes only the last item, ignoring nested and unrelated compiles', async () => {
        const r = bareRenderer();
        const watch = watchCompileDrain(r);
        let done = false;
        watch.done.then(() => { done = true; });
        const [first, last] = launch(r, 2);
        drain(r, first, () => launch(r, 0));
        launch(r, 0);
        await Promise.resolve();
        expect(done).toBe(false);
        drain(r, last);
        await Promise.resolve();
        expect(done).toBe(true);
        watch.dispose();
        expect(Object.hasOwn(r, '_finishPreCompile')).toBe(false);
    });

    it('finishes immediately on an empty queue and restores a shadowed method', async () => {
        const r = bareRenderer();
        const descriptor = { value: r._finishPreCompile, configurable: true, writable: false, enumerable: false };
        Object.defineProperty(r, '_finishPreCompile', descriptor);
        const watch = watchCompileDrain(r);
        launch(r, 0);
        await watch.done;
        watch.dispose();
        expect(Object.getOwnPropertyDescriptor(r, '_finishPreCompile')).toEqual(descriptor);
    });

    it('waits for settlement if the last item is compute work', async () => {
        const r = bareRenderer();
        const watch = watchCompileDrain(r);
        let done = false;
        watch.done.then(() => { done = true; });
        const [first] = launch(r, 1, { compute: true });
        drain(r, first);
        await Promise.resolve();
        expect(done).toBe(false);
        watch.dispose();
    });

    it('declines unsupported or sealed renderers without changing their prototypes', () => {
        expect(watchCompileDrain({})).toBeNull();
        expect(watchCompileDrain(Object.freeze(bareRenderer()))).toBeNull();
    });
});
