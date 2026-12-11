import {
    describe, expect, it, vi,
} from 'vitest';
import { createIconLayerMaker, ICON_LAYER_FLUSH_MS, makeIconLayers } from './theme-icon-layers.js';

const SIZE = 4;
const BYTES = SIZE * SIZE * 4;

/**
 * A worker's globals, as far as the layers read them. A bitmap carries its URL, and the canvas
 * "draws" it as bytes that spell which icon it was, so a mix-up between icons shows.
 */
function workerGlobals({ unfetchable = [], canvas = true } = {}) {
    const calls = [];
    const closed = [];
    const timers = [];
    const env = {
        fetch: vi.fn(async (url) => {
            if (unfetchable.includes(url)) throw new TypeError('Failed to fetch');
            return { blob: async () => ({ url }) };
        }),
        createImageBitmap: vi.fn(async (blob) => ({ url: blob.url, close: () => closed.push(blob.url) })),
        setTimeout: vi.fn((run) => { timers.push(run); return timers.length; }),
        clearTimeout: vi.fn((id) => { timers[id - 1] = null; }),
    };
    if (canvas) {
        env.OffscreenCanvas = class {
            constructor(width, height) {
                calls.push(`canvas:${width}x${height}`);
            }

            getContext(kind, options) {
                calls.push(`context:${kind}:${options?.willReadFrequently}`);
                let drawn = null;
                return {
                    clearRect: (...at) => { calls.push(`clear:${at}`); drawn = null; },
                    drawImage: (image, ...at) => { calls.push(`draw:${image.url}:${at}`); drawn = image.url; },
                    getImageData: (...at) => {
                        calls.push(`read:${at}`);
                        return { data: new Uint8ClampedArray(BYTES).fill(drawn.charCodeAt(drawn.length - 1)) };
                    },
                };
            }
        };
    }
    const runTimers = () => timers.splice(0).forEach((run) => run?.());
    return {
        env, calls, closed, runTimers,
    };
}

describe('an icon made into an atlas layer by the worker', () => {
    it('draws the decoded icon to the layer\'s size on a canvas made for reading, and reads it back', async () => {
        const { env, calls, closed } = workerGlobals();
        const layerOf = createIconLayerMaker(SIZE, env);
        const pixels = await layerOf('https://game/assets/a');
        expect(pixels).toBeInstanceOf(Uint8ClampedArray);
        expect(pixels).toHaveLength(BYTES);
        expect([...new Set(pixels)]).toEqual(['a'.charCodeAt(0)]);
        expect(calls).toEqual([
            'canvas:4x4', 'context:2d:true', 'clear:0,0,4,4', 'draw:https://game/assets/a:0,0,4,4', 'read:0,0,4,4',
        ]);
        expect(closed).toEqual(['https://game/assets/a']);
    });

    it('uses one canvas for every icon, and clears it between them', async () => {
        const { env, calls } = workerGlobals();
        const layerOf = createIconLayerMaker(SIZE, env);
        await layerOf('https://game/assets/a');
        await layerOf('https://game/assets/b');
        expect(calls.filter((call) => call.startsWith('canvas:'))).toHaveLength(1);
        expect(calls.filter((call) => call.startsWith('clear:'))).toHaveLength(2);
    });

    it.each([
        ['an SVG, which no bitmap is made from', 'https://game/assets/a.svg', {}],
        ['a file the worker cannot fetch', 'https://game/assets/a', { unfetchable: ['https://game/assets/a'] }],
        ['a worker with no canvas', 'https://game/assets/a', { canvas: false }],
    ])('rejects for %s', async (_, url, options) => {
        const { env, closed } = workerGlobals(options);
        await expect(createIconLayerMaker(SIZE, env)(url)).rejects.toBeTruthy();
        // (a bitmap that was decoded is closed all the same)
        expect(closed.length).toBe(env.createImageBitmap.mock.calls.length);
    });
});

describe('every icon of the map made into layers', () => {
    const icons = [['https://game/assets/a', 1], ['https://game/assets/b.svg', 2], ['https://game/assets/c', 3]];

    it('tells of each icon exactly once, as its own pixels or as refused, and then says it is done', async () => {
        const { env } = workerGlobals();
        const posted = [];
        await makeIconLayers({ icons, size: SIZE }, (message, transfer) => posted.push({ message, transfer }), env);
        const landed = posted.flatMap((post) => post.message.landed || []);
        const refused = posted.flatMap((post) => post.message.refused || []);
        expect(landed.map((item) => item.layer).sort()).toEqual([1, 3]);
        expect(refused).toEqual([2]);
        landed.forEach((item) => {
            expect(item.pixels).toBeInstanceOf(ArrayBuffer);
            const letter = { 1: 'a', 3: 'c' }[item.layer];
            expect([...new Set(new Uint8Array(item.pixels))]).toEqual([letter.charCodeAt(0)]);
        });
        expect(posted.at(-1).message).toEqual({ done: true });
        expect(posted.filter((post) => post.message.done)).toHaveLength(1);
    });

    it('transfers every layer\'s buffer with the message that carries it', async () => {
        const { env } = workerGlobals();
        const posted = [];
        await makeIconLayers({ icons, size: SIZE }, (message, transfer) => posted.push({ message, transfer }), env);
        posted.forEach(({ message, transfer }) => {
            expect(transfer).toEqual((message.landed || []).map((item) => item.pixels));
        });
    });

    it('sends layers that come close together in one message, on a short timer', async () => {
        const { env, runTimers } = workerGlobals();
        const posted = [];
        const slow = { release: null };
        const { fetch } = env;
        env.fetch = vi.fn(async (url) => {
            if (url.endsWith('/c')) await new Promise((resolve) => { slow.release = resolve; });
            return fetch(url);
        });
        const all = makeIconLayers({ icons, size: SIZE }, (message) => posted.push(message), env);
        await vi.waitFor(() => expect(env.setTimeout).toHaveBeenCalledTimes(1));
        expect(env.setTimeout.mock.calls[0][1]).toBe(ICON_LAYER_FLUSH_MS);
        await vi.waitFor(() => expect(slow.release).toBeTypeOf('function'));
        await new Promise((resolve) => { setTimeout(resolve, 0); });
        expect(posted).toHaveLength(0); // nothing leaves before the timer
        runTimers();
        expect(posted).toHaveLength(1);
        expect(posted[0].landed.map((item) => item.layer)).toEqual([1]);
        expect(posted[0].refused).toEqual([2]);
        slow.release();
        await all;
        expect(posted).toHaveLength(3); // the late one in its own message, then done
        expect(posted[1].landed.map((item) => item.layer)).toEqual([3]);
        expect(posted[2]).toEqual({ done: true });
    });

    it('says it is done for an empty list, and never rejects', async () => {
        const { env } = workerGlobals({ canvas: false });
        const posted = [];
        await makeIconLayers({ icons: undefined, size: SIZE }, (message) => posted.push(message), env);
        expect(posted).toEqual([{ done: true }]);
        await makeIconLayers({ icons, size: SIZE }, (message) => posted.push(message), env);
        expect(posted.at(-2).landed).toEqual([]);
        expect([...posted.at(-2).refused].sort()).toEqual([1, 2, 3]);
    });
});
