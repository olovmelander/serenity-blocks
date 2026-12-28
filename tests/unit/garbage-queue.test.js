import { describe, expect, it, vi } from 'vitest';
import { GarbageQueue } from '../../src/core/garbage.js';

const row = (holeMask, isLastInBurst = false) => ({
    type: 'line', attackId: 31, color: '#013355', holeMask, isLastInBurst, connectBelow: !isLastInBurst,
});

describe('batched incoming attacks', () => {
    it('counts once per limited burst, including blinds, and closes a truncated burst', () => {
        const queue = new GarbageQueue({ maxLines: 3 });
        queue.enqueue({ type: 'blind' });
        const count = vi.spyOn(queue, 'getCappedCount');
        const rows = [row(1), row(2), row(4, true)];
        queue.enqueue([...rows, { type: 'blind' }, { type: 'full_blind' }]);
        expect(count).toHaveBeenCalledOnce();
        expect(queue.dequeueLineBurst()).toEqual([row(1), row(2, true)]);
        expect(rows[1]).toEqual(row(2));
        expect(queue.serialize()).toEqual([{ type: 'blind' }, { type: 'full_blind' }]);
        // Cancellation and recovery may replace the entries between attacks.
        queue.entries = [];
        queue.enqueue(rows);
        expect(queue.dequeueLineBurst()).toEqual(rows);
    });

    it('skips all cap scans in an unlimited duel and keeps source and snapshots independent', () => {
        const queue = new GarbageQueue();
        const count = vi.spyOn(queue, 'getCappedCount');
        const rows = Array.from({ length: 256 }, (_, i) => row(1 << (i % 10), i === 255));
        rows[0].metadata = { sender: 1 };
        queue.enqueue(rows);
        rows[0].metadata.sender = 2;
        const snapshot = queue.serialize();
        snapshot[0].metadata.sender = 3;
        expect(queue.entries[0].metadata.sender).toBe(1);
        expect(queue.dequeueLineBurst()).toHaveLength(256);
        expect(count).not.toHaveBeenCalled();
    });

    it('recovers batched and individual rows in order and keeps full blinds outside the cap', () => {
        const payload = [null, row(1), [row(2), row(4, true)], { type: 'full_blind' }];
        const queue = GarbageQueue.fromSerialized(payload, { maxLines: 2 });
        expect(queue.serialize()).toEqual([row(1), row(2, true), { type: 'full_blind' }]);
        expect(payload[2][0]).toEqual(row(2));
    });
});
