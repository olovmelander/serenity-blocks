// The clouds' file is unpacked by a worker (perf audit 2026-12, step 6): the page's thread paid
// 45-55 ms for it at every launch. Pinned here: the worker's answers, that the page hands the
// file over and takes the four grids back without unpacking anything itself, and that every way
// the worker can fail ends with the same grids, unpacked by the page as before.

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { unpackVolumes, unpackVolumesNow } from '../../src/rendering/odyssey/world/odyssey-cloud-unpack.js';
import { CLOUD_VOLUMES, cloudGrids, createCloudTextures } from '../../src/rendering/odyssey/world/odyssey-cloud-data.js';

const FILE = readFileSync(new URL('../../src/rendering/odyssey/assets/clouds/clouds.dat', import.meta.url));
const RAW = new Uint8Array(gunzipSync(FILE));
/** The four grids, as the file holds them. */
const WHOLE = unpackVolumesNow(RAW.slice());
const same = (a, b) => a.length === b.length && Buffer.from(a.buffer, a.byteOffset, a.length).equals(Buffer.from(b.buffer, b.byteOffset, b.length));

describe('the unpacking in one go', () => {
    it('gives what the stepped unpacking gives', () => {
        const work = unpackVolumes(RAW.slice());
        let step = work.next();
        let yields = 0;
        while (!step.done) { yields += 1; step = work.next(); }
        expect(yields).toBeGreaterThan(10);
        expect(Object.keys(WHOLE)).toEqual(Object.keys(step.value));
        Object.keys(WHOLE).forEach((name) => expect(same(WHOLE[name], step.value[name]), name).toBe(true));
    });

    it('has every grid at its size', () => {
        const grids = cloudGrids();
        expect(Object.keys(WHOLE).sort()).toEqual(['air', 'billow', 'sdf', 'sun']);
        Object.entries(grids).forEach(([name, [x, y, z, c]]) => expect(WHOLE[name].length, name).toBe(x * y * z * c));
    });
});

describe('the worker', () => {
    /** A fresh worker scope; what it posted, with the transfer lists. */
    async function boot() {
        const posted = [];
        const scope = { onmessage: null, postMessage: (msg, transfer) => posted.push({ msg, transfer }) };
        vi.stubGlobal('self', scope);
        vi.resetModules();
        await import('../../src/rendering/odyssey/world/odyssey-cloud-data.worker.js');
        return { scope, posted };
    }
    afterEach(() => vi.unstubAllGlobals());

    it('says it is up, then answers the file with the four grids, their buffers handed over', async () => {
        const { scope, posted } = await boot();
        expect(posted).toEqual([{ msg: { ready: true }, transfer: undefined }]);
        scope.onmessage({ data: { bytes: RAW.slice() } });
        expect(posted).toHaveLength(2);
        const { msg, transfer } = posted[1];
        expect(Object.keys(msg)).toEqual(['volumes']);
        Object.keys(WHOLE).forEach((name) => expect(same(WHOLE[name], msg.volumes[name]), name).toBe(true));
        expect(transfer).toEqual(Object.values(msg.volumes).map((grid) => grid.buffer));
        expect(new Set(transfer).size).toBe(4);
    });

    it('hands a file it cannot unpack back, with why', async () => {
        const { scope, posted } = await boot();
        const bytes = new Uint8Array(10);
        scope.onmessage({ data: { bytes } });
        const { msg, transfer } = posted[1];
        expect(msg.error).toMatch(/10 bytes/);
        expect(msg.bytes).toBe(bytes);
        expect(transfer).toEqual([bytes.buffer]);
    });

    it('answers nonsense with an error, not with a throw', async () => {
        const { scope, posted } = await boot();
        expect(() => scope.onmessage({ data: {} })).not.toThrow();
        expect(typeof posted[1].msg.error).toBe('string');
        expect(posted[1].transfer).toEqual([]);
    });
});

describe('the page', () => {
    /** What the stand-in worker does: 'ok' | 'throws' | 'dies-early' | 'hands-back' | 'dies-late' | 'silent'. */
    let mode = 'ok';
    let workers = [];
    let fetched = 0;
    let warned = [];

    class StandInWorker {
        constructor(url, options) {
            if (mode === 'throws') throw new Error('no workers here');
            this.url = String(url);
            this.options = options;
            this.posted = [];
            this.sent = null;
            this.terminated = false;
            this.onmessage = null;
            this.onerror = null;
            workers.push(this);
            queueMicrotask(() => {
                if (mode === 'dies-early') this.onerror?.({ message: 'it would not start' });
                else this.onmessage?.({ data: { ready: true } });
            });
        }

        postMessage(msg, transfer) {
            // (A real transfer: the sender's array is emptied, as in the browser.)
            const got = structuredClone(msg, { transfer });
            this.posted.push(got);
            queueMicrotask(() => {
                if (this.terminated) return;
                if (mode === 'ok') {
                    const volumes = unpackVolumesNow(got.bytes);
                    this.sent = structuredClone({ volumes }, { transfer: Object.values(volumes).map((g) => g.buffer) });
                    this.onmessage?.({ data: this.sent });
                } else if (mode === 'hands-back') {
                    this.sent = structuredClone({ error: 'could not', bytes: got.bytes }, { transfer: [got.bytes.buffer] });
                    this.onmessage?.({ data: this.sent });
                } else if (mode === 'dies-late') {
                    this.onerror?.({ message: 'it fell over' });
                }
            });
        }

        terminate() { this.terminated = true; }
    }

    beforeEach(() => {
        mode = 'ok';
        workers = [];
        fetched = 0;
        warned = [];
        vi.stubGlobal('document', {});
        vi.stubGlobal('Worker', StandInWorker);
        vi.stubGlobal('fetch', async () => { fetched += 1; return new Response(new Uint8Array(FILE)); });
        vi.spyOn(console, 'warn').mockImplementation((...args) => { warned.push(args.join(' ')); });
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    /** The textures, once the file has landed. */
    async function landed() {
        const onReady = vi.fn();
        const textures = createCloudTextures({ onReady });
        await vi.waitFor(() => {
            if (textures.state.error) throw textures.state.error;
            expect(textures.state.ready).toBe(true);
        }, { timeout: 10000, interval: 5 });
        expect(onReady).toHaveBeenCalledTimes(1);
        return textures;
    }
    const expectWhole = (textures) => {
        const grids = cloudGrids();
        ['sdf', 'sun', 'air', 'billow'].forEach((name) => {
            const { image } = textures[name];
            expect([image.width, image.height, image.depth], name).toEqual(grids[name].slice(0, 3));
            expect(same(image.data, WHOLE[name]), name).toBe(true);
        });
        expect(textures.state.sdf).toBe(textures.sdf.image.data);
    };

    it('hands the file to a worker and takes the four grids it sends, unpacking nothing itself', async () => {
        const textures = await landed();
        expect(workers).toHaveLength(1);
        const [worker] = workers;
        expect(worker.url).toMatch(/odyssey-cloud-data\.worker\.js/);
        expect(worker.options).toEqual({ type: 'module' });
        expect(worker.posted).toHaveLength(1);
        expect(worker.posted[0].bytes.length).toBe(CLOUD_VOLUMES.bytes);
        // The very arrays the worker sent are the textures' (no copy on the page).
        ['sdf', 'sun', 'air', 'billow'].forEach((name) => expect(textures[name].image.data, name).toBe(worker.sent.volumes[name]));
        expectWhole(textures);
        expect(fetched).toBe(1);
        expect(worker.terminated).toBe(true);
        expect(warned).toEqual([]);
    });

    it.each([
        ['there is no worker to be had', 'throws', 1, 0],
        ['the worker fails before it is up', 'dies-early', 1, 1],
        ['the worker hands the file back', 'hands-back', 1, 1],
        ['the worker fails with the file in hand (the file is read again)', 'dies-late', 2, 1],
    ])('unpacks the file itself when %s', async (_, how, reads, warnings) => {
        mode = how;
        const textures = await landed();
        expectWhole(textures);
        expect(fetched).toBe(reads);
        expect(warned).toHaveLength(warnings);
        workers.forEach((worker) => expect(worker.terminated).toBe(true));
    });

    it('unpacks the file itself when the worker never answers', async () => {
        mode = 'silent';
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const onReady = vi.fn();
        const textures = createCloudTextures({ onReady });
        // (The fetch and the gunzip take real time; the patience and the page's slices are the
        // fake clock's, which each turn moves on.)
        const began = performance.now();
        while (!textures.state.ready && !textures.state.error && performance.now() - began < 10000) {
            // eslint-disable-next-line no-await-in-loop
            await vi.advanceTimersByTimeAsync(50);
            // eslint-disable-next-line no-await-in-loop
            await new Promise((resolve) => { setImmediate(resolve); });
        }
        expect(textures.state.error).toBe(null);
        expect(textures.state.ready).toBe(true);
        expect(onReady).toHaveBeenCalledTimes(1);
        expectWhole(textures);
        expect(fetched).toBe(2);
        expect(warned).toHaveLength(1);
        expect(warned[0]).toMatch(/did not answer/);
        expect(workers[0].terminated).toBe(true);
    });

    it('is left alone when the world is gone before the file lands', async () => {
        const onReady = vi.fn();
        const textures = createCloudTextures({ onReady });
        textures.dispose();
        await vi.waitFor(() => expect(workers[0]?.terminated).toBe(true), { timeout: 10000, interval: 5 });
        expect(onReady).not.toHaveBeenCalled();
        expect(textures.state.ready).toBe(false);
        expect(textures.sdf.image.width).toBe(1);
    });

    it('loads nothing when it is told not to, or where there is no page', () => {
        createCloudTextures({ load: false });
        vi.stubGlobal('document', undefined);
        createCloudTextures();
        expect(workers).toHaveLength(0);
        expect(fetched).toBe(0);
    });
});
