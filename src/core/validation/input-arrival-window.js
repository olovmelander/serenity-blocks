// @ts-check

import { sessionTimeMs } from '../network/session-time.js';

// One bucket per distinct arrival millisecond. After expiry there can
// be at most windowMs distinct times, even counting rejected inputs.
// Each bucket enters and leaves the ring once.
export class InputArrivalWindow {
    /** @param {number} windowMs */
    constructor(windowMs) {
        this.times = new Float64Array(windowMs);
        this.counts = new Float64Array(windowMs);
        this.head = 0;
        this.size = 0;
        this.total = 0;
    }

    expire() {
        const now = Math.floor(sessionTimeMs());
        const cutoff = now - this.times.length;
        while (this.size && this.times[this.head] <= cutoff) {
            this.total -= this.counts[this.head];
            this.head = (this.head + 1) % this.times.length;
            this.size--;
        }
        return now;
    }

    get recent() {
        this.expire();
        return this.total;
    }

    record() {
        const now = this.expire();
        const next = (this.head + this.size) % this.times.length;
        const last = next === 0 ? this.times.length - 1 : next - 1;
        if (this.size && this.times[last] === now) {
            this.counts[last]++;
        } else {
            this.times[next] = now;
            this.counts[next] = 1;
            this.size++;
        }
        this.total++;
        return this.total;
    }
}
