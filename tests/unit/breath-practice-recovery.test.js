import {
    describe, expect, it, vi,
} from 'vitest';
import {
    LEGACY_PRACTICE_KEY, PRACTICE_KEY, readPracticeLog, recordPractice,
} from '../../src/ui/effects/breathwork-practice-log.js';
import {
    BREATH_PRACTICE_KEY, addBreathPractice, readBreathPractice, trackStandalonePractice,
} from '../../src/ui/effects/breathing/breath-practice.js';

const sitting = (storage) => recordPractice({ id: 'FIRST', seconds: 60 }, storage).recorded;
const stretch = (storage) => addBreathPractice('coherence', 60, storage);
const guided = JSON.stringify({
    v: 2, count: 2, seconds: 1800, entries: [],
});
const solo = JSON.stringify({ v: 1, seconds: 1800, worlds: { coherence: 1800 } });

function store(key, raw) {
    const disk = new Map([[key, raw]]);
    return {
        getItem: (id) => disk.get(id) ?? null,
        setItem: (id, value) => disk.set(id, value),
        removeItem: (id) => disk.delete(id),
    };
}

describe('practice while storage is briefly unavailable', () => {
    function practice(storage) {
        const guide = { isActive: true, currentTechnique: 'coherence' };
        const target = new EventTarget();
        const doc = Object.assign(new EventTarget(), { hidden: false });
        const onRecorded = vi.fn();
        let time = 0;
        const tracker = trackStandalonePractice({
            guide, storage, target, doc, onRecorded, now: () => time,
        });
        function change(seconds, world) {
            time += seconds * 1000;
            guide.currentTechnique = world;
            target.dispatchEvent(new Event('breathingTechniqueChange'));
        }
        return {
            change, tracker, onRecorded, target, doc, advance: (seconds) => { time += seconds * 1000; },
        };
    }

    it.each(['getItem', 'setItem'])('retries once against the latest totals after %s recovers', (method) => {
        const storage = store(BREATH_PRACTICE_KEY, solo);
        const { change, tracker, onRecorded } = practice(storage);
        const failure = vi.spyOn(storage, method).mockImplementation(() => { throw new Error('denied'); });
        change(45, 'calm-sleep');
        change(7200, 'coherence');
        change(5, 'calm-sleep');
        change(3600, 'coherence');
        expect(onRecorded).not.toHaveBeenCalled();
        failure.mockRestore();
        // A second tab added practice during the outage.
        expect(stretch(storage)).toBe(true);
        tracker.flush();
        expect(readBreathPractice(storage).worlds).toEqual({ coherence: 1905, 'calm-sleep': 3600 });
        expect(onRecorded).toHaveBeenCalledOnce();
        tracker.flush();
        tracker.stop();
        expect(readBreathPractice(storage).seconds).toBe(5505);
        expect(onRecorded).toHaveBeenCalledOnce();
    });

    it('saves on pagehide, even before visibility changes, without crediting hidden time', () => {
        const storage = store(BREATH_PRACTICE_KEY, solo);
        const {
            advance, tracker, onRecorded, target, doc,
        } = practice(storage);
        advance(50);
        target.dispatchEvent(new Event('pagehide'));
        expect(readBreathPractice(storage).seconds).toBe(1850);
        advance(120);
        doc.hidden = true;
        doc.dispatchEvent(new Event('visibilitychange'));
        tracker.stop();
        expect(readBreathPractice(storage).seconds).toBe(1850);
        expect(onRecorded).toHaveBeenCalledOnce();
    });

    it.each(['{bad', '{"v":1,"worlds":{"coherence":10,"calm-sleep":"60"}}'])(
        'waits for a damaged record to be restored before adding time to %s',
        (raw) => {
            const storage = store(BREATH_PRACTICE_KEY, raw);
            const { change, tracker, onRecorded } = practice(storage);
            change(70, 'calm-sleep');
            expect(storage.getItem(BREATH_PRACTICE_KEY)).toBe(raw);
            storage.setItem(BREATH_PRACTICE_KEY, solo);
            tracker.stop();
            expect(readBreathPractice(storage).seconds).toBe(1870);
            expect(onRecorded).toHaveBeenCalledOnce();
        },
    );

    it('can retry when the browser initially denied access to localStorage itself', () => {
        const storage = store(BREATH_PRACTICE_KEY, solo);
        const win = {};
        let denied = true;
        Object.defineProperty(win, 'localStorage', {
            get() {
                if (denied) throw new Error('inaccessible');
                return storage;
            },
        });
        vi.stubGlobal('window', win);
        try {
            const { change, tracker } = practice();
            change(70, 'calm-sleep');
            denied = false;
            tracker.stop();
            expect(readBreathPractice(storage).seconds).toBe(1870);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe.each([
    [PRACTICE_KEY, guided, sitting, readPracticeLog],
    [LEGACY_PRACTICE_KEY, guided, sitting, readPracticeLog],
    [BREATH_PRACTICE_KEY, solo, stretch, readBreathPractice],
])('practice history under %s', (key, saved, append, read) => {
    it('never replaces an unreadable history and resumes from the original total', () => {
        const storage = store(key, saved);
        const { getItem } = storage;
        storage.getItem = (id) => {
            if (id === key) throw new Error('inaccessible');
            return getItem(id);
        };
        expect(append(storage)).toBe(false);
        storage.getItem = getItem;
        expect(storage.getItem(key)).toBe(saved);
        expect(read(storage).seconds).toBe(1800);
        expect(append(storage)).toBe(true);
        expect(read(storage).seconds).toBe(1860);
    });

    it('protects invalid and newer saves and requires a real write', () => {
        expect(append(null)).toBe(false);
        const future = JSON.stringify({ ...JSON.parse(saved), v: 3 });
        for (const raw of [future, '{bad', '[]', '', 'null']) {
            const storage = store(key, raw);
            expect(append(storage)).toBe(false);
            expect(storage.getItem(key)).toBe(raw);
        }
    });
});

it('counts a successful migration once when removing the old key fails', () => {
    const storage = store(LEGACY_PRACTICE_KEY, guided);
    storage.removeItem = () => { throw new Error('blocked'); };
    expect(sitting(storage)).toBe(true);
    expect(readPracticeLog(storage)).toMatchObject({ count: 3, seconds: 1860 });
    expect(storage.getItem(LEGACY_PRACTICE_KEY)).toBe(guided);
});

describe.each([PRACTICE_KEY, LEGACY_PRACTICE_KEY])('partially readable guided history under %s', (key) => {
    it.each([
        { seconds: '1800' },
        { entries: [{ id: 'BASE', holds: ['bad'] }] },
        { last: { id: 'FLOW', at: 'yesterday' } },
        { entries: [{ id: 'BASE', seconds: 900 }, null] },
        { entries: [{ id: 'BASE', seconds: '900' }] },
        { entries: [{ id: 'BASE', holds: [{ round: 1, seconds: 'unknown' }] }] },
        { entries: [{ id: 'BASE', holds: { round: 1, seconds: 41 } }] },
    ])('leaves recoverable fields intact when adding to %j', (damage) => {
        const raw = JSON.stringify({ ...JSON.parse(guided), ...damage });
        const storage = store(key, raw);
        expect(readPracticeLog(storage).count).toBe(2);
        expect(sitting(storage)).toBe(false);
        expect(storage.getItem(key)).toBe(raw);
        if (key === LEGACY_PRACTICE_KEY) expect(storage.getItem(PRACTICE_KEY)).toBeNull();
        storage.setItem(key, guided);
        expect(sitting(storage)).toBe(true);
        expect(readPracticeLog(storage)).toMatchObject({ count: 3, seconds: 1860 });
    });

    it('can extend a first-version log without the fields introduced later', () => {
        const storage = store(key, JSON.stringify({ count: 2, seconds: 1800, last: { id: 'REST' } }));
        expect(sitting(storage)).toBe(true);
        expect(readPracticeLog(storage)).toMatchObject({
            count: 3, seconds: 1860, entries: [{ id: 'FIRST' }],
        });
    });
});
