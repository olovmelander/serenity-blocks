import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { recordSnapshotReceipt, shouldHoldDelta } from '../../src/core/multiplayer/ffa/snapshot-pressure.js';

beforeEach(() => vi.useFakeTimers({ toFake: ['performance'] }));
afterEach(() => vi.useRealTimers());

function room(seats = 8) {
    const ids = Array.from({ length: seats }, (_, i) => `P${i}`);
    const game = {
        gamePhase: 'playing',
        players: new Map(ids.map((id) => [id, {}])),
        localPlayerId: 'P0',
        roundGeneration: 1,
        migrationEpoch: 0,
        snapshotSeq: 0,
        _peerLocalSimEnabled: true,
        network: {
            matchNonce: 'first',
            lastKeyframeSnapshot: {},
            fullSnapshotIntervalMs: 250,
            lastFullSnapshotAt: 0,
        },
    };

    function offer(age = 250) {
        game.snapshotSeq += 1;
        game.network.lastFullSnapshotAt = performance.now() - age;
        return !shouldHoldDelta(game);
    }

    // Only report boards offered by the host. A delayed pulse crosses
    // at least two subsequent full boards. A current one names the latest.
    function pulse(age, elapsed = 1000, count = seats - 1) {
        vi.advanceTimersByTime(elapsed - age);
        expect(offer()).toBe(true);
        const seenSnapshot = game.snapshotSeq;
        for (let ms = 250; ms <= age; ms += 250) {
            // A delayed receipt must cross two actual broadcasts, even
            // when only one keyframe interval has elapsed.
            if (age < 500) {
                vi.advanceTimersByTime(125);
                expect(offer(125)).toBe(true);
                vi.advanceTimersByTime(125);
            } else {
                vi.advanceTimersByTime(250);
            }
            expect(offer()).toBe(true);
        }
        vi.advanceTimersByTime(age % 250);
        for (const id of ids.slice(1, count + 1)) {
            recordSnapshotReceipt(game, id, {
                seenSnapshot, roundGeneration: game.roundGeneration, viewEpoch: game.migrationEpoch,
            });
        }
    }

    function interval() {
        const sent = [];
        expect(offer()).toBe(true);
        for (let age = 34; age < 250; age += 34) {
            vi.advanceTimersByTime(34);
            if (offer(age)) sent.push(age);
        }
        vi.advanceTimersByTime(12);
        expect(offer()).toBe(true);
        return sent;
    }

    function recover() {
        pulse(600);
        pulse(600);
        for (let n = 0; n < 3; n++) pulse(0, 2000);
    }
    return {
        game, pulse, offer, interval, recover,
    };
}

const unpaced = [34, 68, 102, 136, 170, 204, 238];

// Eight seats, link 829900581. Only three of the six reporting guests
// advance on the second pulse. The rolling majority still shows a backlog
// when P6 needs recovery, before the next ping could confirm severe delay.
function delayedRecovery(seats = 8, fastThird = false) {
    const { game, offer, interval } = room(seats);
    const at = (ms) => vi.advanceTimersByTime(ms - performance.now());
    const board = (ms) => {
        at(ms);
        expect(offer()).toBe(true);
        return game.snapshotSeq;
    };
    const receipt = (ms, id, seenSnapshot) => {
        at(ms);
        recordSnapshotReceipt(game, id, {
            seenSnapshot, roundGeneration: game.roundGeneration, viewEpoch: game.migrationEpoch,
        });
    };
    const early = board(6555);
    const first = board(6587);
    const second = board(6619);
    const latest = board(6667);
    board(6827);
    board(7099);
    receipt(7144, 'P4', first);
    receipt(7144, 'P6', latest);
    receipt(7160, 'P1', first);
    receipt(7160, 'P3', second);
    receipt(7176, seats === 8 ? 'P7' : 'P2', second);
    receipt(7176, 'P5', early);

    const older = board(7195);
    const newer = board(7259);
    const recent = board(7600);
    board(7899);
    board(8059);
    receipt(8104, 'P1', newer);
    receipt(8104, 'P4', newer);
    receipt(8120, 'P5', fastThird ? recent : older);
    at(8600);
    game.hostResyncInputBarriers = new Map([['P6', { status: 'prepare', roundGeneration: 1 }]]);
    return { game, offer, interval };
}

it('reserves one ping interval for a pending repair while every due keyframe still goes out', () => {
    const { offer, interval } = delayedRecovery();
    expect(offer(173)).toBe(false);
    for (let n = 0; n < 4; n++) expect(interval()).toEqual([]);
    expect(interval()).toEqual(unpaced);
});

it('does not renew the pause from the same five receipts while the repair stays open', () => {
    const { game, offer, interval } = room();
    for (let seq = 1; seq <= 4; seq++) {
        if (seq > 1) vi.advanceTimersByTime(250);
        expect(offer()).toBe(true);
    }
    const report = () => {
        for (let id = 1; id <= 5; id++) {
            recordSnapshotReceipt(game, `P${id}`, {
                seenSnapshot: id <= 3 ? 1 : 2, roundGeneration: 1, viewEpoch: 0,
            });
        }
    };
    report();
    game.hostResyncInputBarriers = new Map([['P6', { status: 'prepare', roundGeneration: 1 }]]);
    for (let n = 0; n < 4; n++) expect(interval()).toEqual([]);
    report();
    expect(interval()).toEqual(unpaced);
});

it.each(['none', 'ready', 'old round', 'gone', 'only four delayed', 'stale', 'two slow', 'smaller'])(
    'does not reserve upload without both current repair and shared delay (%s)',
    (reason) => {
        const { game, interval } = delayedRecovery(reason === 'smaller' ? 7 : 8, reason === 'two slow');
        const barriers = game.hostResyncInputBarriers;
        if (reason === 'none') barriers.clear();
        if (reason === 'ready') barriers.get('P6').status = 'requirement';
        if (reason === 'old round') barriers.get('P6').roundGeneration -= 1;
        if (reason === 'gone') game.players.get('P6').isDisconnected = true;
        if (reason === 'only four delayed') game.players.get('P3').isDisconnected = true;
        if (reason === 'stale') vi.advanceTimersByTime(100);
        expect(interval()).toEqual(unpaced);
    },
);

it.each(['round', 'migration', 'session', 'seats', 'fixed tick', 'missing baseline'])(
    'does not carry a recovery reservation into a different context (%s)',
    (reason) => {
        const { game, offer, interval } = delayedRecovery();
        expect(offer(173)).toBe(false);
        if (reason === 'round') game.roundGeneration++;
        if (reason === 'migration') game.migrationEpoch++;
        if (reason === 'session') game.network.matchNonce = 'next';
        if (reason === 'seats') game.players.delete('P7');
        if (reason === 'fixed tick') game._fixedTickEnabled = true;
        if (reason === 'missing baseline') game.network.lastKeyframeSnapshot = null;
        expect(interval()).toEqual(unpaced);
    },
);

it('restores five intermediate boards before resuming the full stream after sustained pressure', () => {
    const { recover, interval, pulse } = room();
    recover();
    expect(interval()).toEqual([68, 102, 136, 170, 238]);
    pulse(0, 2000);
    pulse(0, 2000);
    expect(interval()).toHaveLength(5);
    pulse(0);
    expect(interval()).toEqual(unpaced);
});

it.each(['round', 'migration', 'session', 'seats', 'expiry', 'fixed tick', 'missing baseline'])(
    'retires the final spacing step on %s',
    (reason) => {
        const { game, recover, interval } = room();
        recover();
        if (reason === 'round') game.roundGeneration++;
        if (reason === 'migration') game.migrationEpoch++;
        if (reason === 'session') game.network.matchNonce = 'next';
        if (reason === 'seats') game.players.delete('P7');
        if (reason === 'expiry') vi.advanceTimersByTime(3101);
        if (reason === 'fixed tick') game._fixedTickEnabled = true;
        if (reason === 'missing baseline') game.network.lastKeyframeSnapshot = null;
        expect(interval()).toEqual(unpaced);
    },
);

it('keeps healthy or smaller rooms at the original rate', () => {
    const healthy = room();
    healthy.pulse(600);
    expect(healthy.interval()).toEqual(unpaced);
    const smaller = room(7);
    smaller.recover();
    expect(smaller.interval()).toEqual(unpaced);
});

it('lets renewed severe pressure override the final spacing step and still sends the keyframe', () => {
    const { recover, pulse, interval } = room();
    recover();
    pulse(1100, 2000);
    expect(interval()).toEqual([]);
});

it('restores intermediate boards cautiously following a severe backlog in a full room', () => {
    const { pulse, interval } = room();
    pulse(1100, 2000);
    expect(interval()).toEqual([]);
    pulse(0, 2000);
    expect(interval()).toEqual([136]);
    for (let n = 0; n < 6; n++) pulse(0, 2000);
    expect(interval()).toEqual([136]);
    for (let n = 0; n < 4; n++) pulse(0, 2000);
    expect(interval()).toEqual([68, 136, 204]);
});

it.each([8, 7, 4])('waits for the majority to catch up only in a full room (%i seats)', (seats) => {
    const { pulse, interval } = room(seats);
    if (seats === 4) {
        // With only three guests, enter this level via severe pressure.
        pulse(1100, 2000);
        pulse(0, 2000);
    } else {
        pulse(800);
    }
    expect(interval()).toEqual([136]);
    // The usual ten seconds have elapsed, but the majority is still
    // receiving snapshots more than one keyframe interval behind.
    for (let n = 0; n < 5; n++) pulse(350, 2000);
    expect(interval()).toEqual(seats === 8 ? [136] : [68, 136, 204]);
    // The first reply can still see six fresh delayed samples from
    // the previous pulse. By the second, the majority is current.
    pulse(0, 1000);
    pulse(0, 1000);
    expect(interval()).toEqual([68, 136, 204]);
});

it.each(['expiry', 'rematch', 'migration', 'severe'])('does not strand the full room on delayed receipts after %s', (event) => {
    const { game, pulse, interval } = room();
    pulse(800);
    for (let n = 0; n < 6; n++) pulse(250, 2000);
    expect(interval()).toEqual([136]);
    if (event === 'expiry') vi.advanceTimersByTime(3101);
    if (event === 'rematch') game.roundGeneration += 1;
    if (event === 'migration') game.migrationEpoch += 1;
    if (event === 'severe') pulse(1100, 2000);
    expect(interval()).toEqual(event === 'severe' ? [] : unpaced);
});

it('uses the configured interval, skips missed slots and starts over with a replacement keyframe', () => {
    const { game, offer, recover } = room();
    recover();
    game.network.fullSnapshotIntervalMs = 300;
    expect(offer(300)).toBe(true);
    function at(elapsed, age) {
        vi.advanceTimersByTime(elapsed);
        return offer(age);
    }
    expect(at(49, 49)).toBe(false);
    expect(at(1, 50)).toBe(true);
    expect(at(101, 151)).toBe(true);
    expect(at(12, 163)).toBe(false);
    game.network.lastKeyframeSnapshot = null;
    expect(at(1, 164)).toBe(true);
    game.network.lastKeyframeSnapshot = {};
    expect(at(10, 10)).toBe(false);
    expect(at(40, 50)).toBe(true);
    expect(at(250, 300)).toBe(true);
});

it.each(['quiet', 'same session with seven seats'])('does not renew severe spacing when %s', (scenario) => {
    const { pulse, interval } = room(scenario === 'quiet' ? 8 : 7);
    pulse(1100, 2000);
    pulse(0, 2000);
    expect(interval()).toEqual([136]);
    if (scenario === 'quiet') {
        vi.advanceTimersByTime(3101);
        expect(interval()).toEqual(unpaced);
    } else {
        for (let n = 0; n < 6; n++) pulse(0, 2000);
        expect(interval()).toEqual([68, 136, 204]);
    }
});
