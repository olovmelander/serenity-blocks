import { describe, expect, it } from 'vitest';
import {
    LEGACY_PRACTICE_KEY, PRACTICE_KEY, readPracticeLog, recordPractice,
} from '../../src/ui/effects/breathwork-practice-log.js';
import {
    BREATH_PRACTICE_KEY, addBreathPractice, readBreathPractice,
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
