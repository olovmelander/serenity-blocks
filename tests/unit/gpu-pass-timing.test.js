import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import Backend from 'three/src/renderers/common/Backend.js';
import TimestampQueryPool from 'three/src/renderers/common/TimestampQueryPool.js';
import { beginGpuSample } from '../../src/rendering/gpu-pass-timing.js';

// Use the installed timer lifecycle. Substitute only command execution and timestamp readback.
function harness(gpu = true) {
    const pool = new TimestampQueryPool();
    const queued = [];
    pool.getDuration = (timer) => (timer.lost ? null : timer.elapsed);
    const allocate = (pass) => {
        const timers = pool._retainTimers();
        queued.push({ pass, timers });
    };
    const backend = Object.assign(Object.create(Backend.prototype), {
        isWebGPUBackend: gpu,
        timestampQueryPool: pool,
        getTimestampUID: (pass) => pass.uid,
        beginRender: allocate,
        beginCompute: allocate,
        finishRender: vi.fn(),
        finishCompute: vi.fn(),
    });
    Object.defineProperty(backend, 'hasTimestamp', { value: true });
    function flush() {
        for (const { pass, timers } of queued.splice(0)) {
            for (const timer of timers) timer.elapsed += pass.ms;
            pool._releaseTimers(timers, pass.lost);
        }
    }
    return { backend, pool, flush };
}

describe('r188 GPU sample ownership', () => {
    it('collects each WebGPU pass once, even with nested draws and compute in between', async () => {
        const h = harness();
        const { backend } = h;
        const before = backend.beginRender;
        const finish = beginGpuSample(h, true);
        backend.beginRender({ uid: 'r:1:0:f5', ms: 1 });
        backend.beginRender({ uid: 'r:2:1:f5', ms: 3 });
        backend.finishRender();
        backend.beginCompute({ uid: 'c:1:0:f5', ms: 7 });
        backend.finishCompute();
        backend.finishRender();
        const result = finish();
        expect(backend.beginRender).toBe(before);
        expect(h.pool.timers.size).toBe(0);
        h.flush();
        expect(await result).toEqual({
            renderMs: 4, computeMs: 7, passes: new Map([['r:1:0:f5', 1], ['r:2:1:f5', 3]]),
        });
    });

    it('keeps WebGL queries active through the draw and counts only the outer interval', async () => {
        const h = harness(false);
        const finish = beginGpuSample(h);
        h.backend.beginRender({ uid: 'outer', ms: 2 });
        h.backend.beginRender({ uid: 'inner', ms: 3 });
        h.backend.finishRender();
        expect(h.pool.timers.size).toBe(1);
        h.backend.finishRender();
        expect(h.pool.timers.size).toBe(0);
        const result = finish();
        h.flush();
        expect((await result).renderMs).toBe(5);
    });

    it('drops empty, lost or rejected queries without recycling an old measurement', async () => {
        const h = harness();
        expect(await beginGpuSample(h)()).toBeNull();
        const finish = beginGpuSample(h);
        h.backend.beginRender({ uid: 'good', ms: 5 });
        h.backend.beginRender({ uid: 'lost', ms: 4, lost: true });
        h.flush();
        expect(await finish()).toBeNull();
        const broken = harness();
        broken.backend.beginTimer = () => ({});
        broken.backend.endTimer = async () => { throw new Error('device lost'); };
        const release = beginGpuSample(broken);
        broken.backend.beginRender({ uid: 'broken' });
        expect(await release()).toBeNull();
    });

    it('leaves unsupported devices alone and unwinds failed WebGL draws', async () => {
        expect(beginGpuSample({ backend: { hasTimestamp: false } })).toBeNull();
        const h = harness(false);
        const before = h.backend.beginRender;
        const finish = beginGpuSample(h);
        h.backend.beginRender({ uid: 'partial', ms: 1 });
        const result = finish();
        h.flush();
        expect(await result).toBeNull();
        expect(h.pool.timers.size).toBe(0);
        expect(h.backend.beginRender).toBe(before);
    });

    it('rolls back a partial attachment and respects read-only inspector hooks', () => {
        const h = harness();
        const original = h.backend.beginRender;
        Object.defineProperty(h.backend, 'beginCompute', { writable: false });
        expect(beginGpuSample(h, true)).toBeNull();
        expect(h.backend.beginRender).toBe(original);
        Object.freeze(h.backend);
        expect(beginGpuSample(h)).toBeNull();
    });

    it('does not read accessor hooks or overwrite an inherited read-only method', () => {
        const h = harness();
        const get = vi.fn(() => () => {});
        Object.defineProperty(h.backend, 'beginRender', { get });
        expect(beginGpuSample(h)).toBeNull();
        expect(get).not.toHaveBeenCalled();

        const gl = harness(false);
        Object.defineProperty(gl.backend, 'finishRender', { writable: false });
        const child = Object.create(gl.backend);
        expect(beginGpuSample({ backend: child })).toBeNull();
        expect(Object.hasOwn(child, 'beginRender')).toBe(false);
    });

    it('pins WebGPU query allocation to pass begin and automatic readback to animation', () => {
        const read = (file) => readFileSync(new URL(`../../node_modules/three/${file}`, import.meta.url), 'utf8');
        for (const source of [read('src/renderers/webgpu/WebGPUBackend.js'), read('build/three.webgpu.js')]) {
            for (const [signature, call] of [
                ['beginRender( renderContext ) {', 'this.initTimestampQuery( renderContext, descriptor );'],
                ['beginCompute( computeGroup ) {', 'this.initTimestampQuery( computeGroup, _computePassDescriptor );'],
            ]) {
                const start = source.indexOf(signature, source.indexOf('class WebGPUBackend extends Backend {'));
                expect(start).toBeGreaterThan(-1);
                const end = source.indexOf('\n\t}', start);
                expect(end).toBeGreaterThan(start);
                expect(source.slice(start, end)).toContain(call);
            }
            expect(source).toContain('timestampQueryPool.allocateQueries()');
        }
        expect(read('src/renderers/common/Animation.js')).toContain('backend.resolveTimestamps()');
    });
});
