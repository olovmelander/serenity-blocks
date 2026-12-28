function cloneEntry(entry) {
    return JSON.parse(JSON.stringify(entry));
}

export class GarbageQueue {
    /**
     * @param {{ maxLines?: number }} [options] maxLines: most rows that may wait at once; rows
     *   sent past it are dropped (versus play: VERSUS_MAX_PENDING_LINES).
     */
    constructor({ maxLines = Infinity } = {}) {
        this.entries = [];
        this.maxLines = maxLines > 0 ? maxLines : Infinity;
    }

    enqueue(entries) {
        if (!entries) return;
        // Recovery and cancellation can replace the entries between attacks.
        // Recount only when this batch first needs a limit.
        let used = null;
        const append = (entry) => {
            if (this.maxLines !== Infinity && (entry?.type === 'line' || entry?.type === 'blind')) {
                used ??= this.getCappedCount();
                if (used >= this.maxLines) {
                    if (entry.type === 'line') this._closeTruncatedBurst(entry.attackId);
                    return;
                }
                used++;
            }
            this.entries.push(cloneEntry(entry));
        };
        if (Array.isArray(entries)) entries.forEach(append);
        else append(entries);
    }

    _closeTruncatedBurst(attackId) {
        const last = this.entries[this.entries.length - 1];
        if (last?.type === 'line' && last.attackId === attackId && !last.isLastInBurst) {
            last.isLastInBurst = true;
            last.connectBelow = false;
        }
    }

    enqueueAttack(attack, context = {}) {
        if (!attack) return;
        const entries = attack.expandEntries(context);
        this.enqueue(entries);
    }

    getTotalLines() {
        return this.entries.reduce((sum, entry) => (entry.type === 'line' ? sum + 1 : sum), 0);
    }

    /** Pending blind pieces ('blind' entries). */
    getBlindPieceCount() {
        return this.entries.reduce((sum, entry) => (entry.type === 'blind' ? sum + 1 : sum), 0);
    }

    /** Entries that count toward maxLines: rows and blind pieces (full blinds do not). */
    getCappedCount() {
        return this.entries.reduce(
            (sum, entry) => (entry.type === 'line' || entry.type === 'blind' ? sum + 1 : sum),
            0,
        );
    }

    isEmpty() {
        return this.entries.length === 0;
    }

    /**
     * Take the first burst of rows waiting. Blind entries ahead of it never hold it back: they
     * wait for placed pieces (blind.js takeSpawnBlinds), the rows go in at the next spawn.
     */
    dequeueLineBurst() {
        const start = this.entries.findIndex((entry) => entry.type === 'line');
        if (start < 0) {
            return [];
        }

        let end = start;
        while (end < this.entries.length && this.entries[end].type === 'line') {
            end++;
            if (this.entries[end - 1].isLastInBurst) {
                break;
            }
        }
        return this.entries.splice(start, end - start);
    }

    clear() {
        this.entries = [];
    }

    serialize() {
        return this.entries.map((entry) => cloneEntry(entry));
    }

    static fromSerialized(payload, options) {
        const queue = new GarbageQueue(options);
        if (Array.isArray(payload)) {
            queue.enqueue(payload.flatMap((entry) => entry || []));
        }
        return queue;
    }
}
