import {
    describe, expect, it, vi,
} from 'vitest';
import { fillIconAtlasOffThread, ICON_WORKER_PATIENCE_MS } from './theme-icon-atlas-fill.js';

const SIZE = 2;
const BYTES = SIZE * SIZE * 4;
const icons = [['/assets/a.avif', 1], ['assets/b.avif', 2], ['https://cdn.example/c.avif', 3]];

function setup({ worker: given, throwsOnPost = false } = {}) {
    const worker = given === undefined ? {
        posted: [],
        terminate: vi.fn(),
        postMessage(message) {
            if (throwsOnPost) throw new Error('could not be cloned');
            this.posted.push(message);
        },
    } : given;
    const timers = [];
    const env = {
        startWorker: vi.fn(() => worker),
        setTimeout: vi.fn((run, ms) => { timers.push({ run, ms }); return timers.length; }),
        clearTimeout: vi.fn((id) => { if (timers[id - 1]) timers[id - 1].run = null; }),
    };
    const landed = vi.fn();
    const refused = vi.fn();
    const fill = fillIconAtlasOffThread(
        { icons, size: SIZE, base: 'https://game.example/play/index.html' },
        { landed, refused },
        env,
    );
    return {
        worker, env, landed, refused, fill, timers,
    };
}

const layer = (n, bytes = BYTES) => ({ layer: n, pixels: new Uint8Array(bytes).fill(n).buffer });

describe('the orbs\' icons made into layers off the page\'s thread: the page\'s half', () => {
    it('returns null where no worker can be started, and tells of nothing', () => {
        const { fill, landed, refused } = setup({ worker: null });
        expect(fill).toBeNull();
        expect(landed).not.toHaveBeenCalled();
        expect(refused).not.toHaveBeenCalled();
    });

    it('hands the worker every icon with its URL made absolute against the page', () => {
        const { worker } = setup();
        expect(worker.posted).toEqual([{
            size: SIZE,
            icons: [
                ['https://game.example/assets/a.avif', 1],
                ['https://game.example/play/assets/b.avif', 2],
                ['https://cdn.example/c.avif', 3],
            ],
        }]);
    });

    it('passes on the layers that land, as bytes, and stops the worker once every icon is told of', () => {
        const { worker, landed, refused } = setup();
        worker.onmessage({ data: { landed: [layer(1), layer(3)], refused: [] } });
        expect(landed).toHaveBeenCalledTimes(1);
        const got = landed.mock.calls[0][0];
        expect(got.map((item) => item.layer)).toEqual([1, 3]);
        got.forEach((item) => {
            expect(item.pixels).toBeInstanceOf(Uint8Array);
            expect([...item.pixels]).toEqual(new Array(BYTES).fill(item.layer));
        });
        expect(worker.terminate).not.toHaveBeenCalled();
        worker.onmessage({ data: { landed: [layer(2)], refused: [] } });
        expect(landed).toHaveBeenCalledTimes(2);
        expect(refused).not.toHaveBeenCalled();
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('gives the page the icons the worker refuses, by the URLs the page gave', () => {
        const { worker, landed, refused } = setup();
        worker.onmessage({ data: { landed: [layer(1)], refused: [2] } });
        expect(refused).toHaveBeenCalledWith(['assets/b.avif']);
        expect(landed.mock.calls[0][0].map((item) => item.layer)).toEqual([1]);
    });

    it('refuses a layer of the wrong size, and tells of no icon twice', () => {
        const { worker, landed, refused } = setup();
        worker.onmessage({ data: { landed: [layer(1, BYTES - 4), layer(2)], refused: [] } });
        expect(refused).toHaveBeenCalledWith(['/assets/a.avif']);
        worker.onmessage({ data: { landed: [layer(1), layer(2), layer(9)], refused: [2] } });
        expect(landed).toHaveBeenCalledTimes(1);
        expect(refused).toHaveBeenCalledTimes(1);
    });

    it('gives the page whatever is left when the worker says it is done', () => {
        const { worker, refused } = setup();
        worker.onmessage({ data: { landed: [layer(2)], refused: [] } });
        worker.onmessage({ data: { done: true } });
        expect(refused).toHaveBeenCalledWith(['/assets/a.avif', 'https://cdn.example/c.avif']);
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it.each(['onerror', 'onmessageerror'])('gives the page every icon left when the worker fails (%s)', (handler) => {
        const { worker, landed, refused } = setup();
        worker.onmessage({ data: { landed: [layer(3)], refused: [] } });
        worker[handler]({ message: 'it broke' });
        expect(refused).toHaveBeenCalledWith(['/assets/a.avif', 'assets/b.avif']);
        expect(worker.terminate).toHaveBeenCalledTimes(1);
        // (what a dead worker still says is not heard)
        worker.onmessage({ data: { landed: [layer(1)], refused: [] } });
        expect(landed).toHaveBeenCalledTimes(1);
    });

    it('gives up on a worker that goes silent, and starts the wait again at each message', () => {
        const { worker, refused, timers } = setup();
        expect(timers.map((timer) => timer.ms)).toEqual([ICON_WORKER_PATIENCE_MS]);
        worker.onmessage({ data: { landed: [layer(1)], refused: [] } });
        expect(timers).toHaveLength(2);
        expect(timers[0].run).toBeNull();
        timers[1].run();
        expect(refused).toHaveBeenCalledWith(['assets/b.avif', 'https://cdn.example/c.avif']);
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('gives the page every icon when the job cannot be handed over', () => {
        const { fill, refused, worker } = setup({ throwsOnPost: true });
        expect(fill).not.toBeNull();
        expect(refused).toHaveBeenCalledWith(icons.map(([url]) => url));
        expect(worker.terminate).toHaveBeenCalledTimes(1);
    });

    it('stop() ends it without telling of anything more', () => {
        const {
            fill, worker, landed, refused,
        } = setup();
        fill.stop();
        fill.stop();
        expect(worker.terminate).toHaveBeenCalledTimes(1);
        worker.onmessage({ data: { landed: [layer(1)], refused: [2] } });
        worker.onerror({});
        expect(landed).not.toHaveBeenCalled();
        expect(refused).not.toHaveBeenCalled();
    });
});
