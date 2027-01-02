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
        STATE_SYNC_RATE: 30,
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

// Give the host six mildly delayed guests. On the next ping several of
// them fall another full board interval behind, before a repair begins.
function risingPressure(count, reason = '') {
    const { game, offer, interval } = room();
    function broadcast(elapsed) {
        vi.advanceTimersByTime(elapsed);
        expect(offer()).toBe(true);
        return game.snapshotSeq;
    }
    function report(id, seenSnapshot) {
        recordSnapshotReceipt(game, id, { seenSnapshot, roundGeneration: 1, viewEpoch: 0 });
    }
    const first = broadcast(0);
    broadcast(200);
    broadcast(200);
    vi.advanceTimersByTime(150);
    for (let i = 1; i <= 6; i++) report(`P${i}`, first);
    const older = broadcast(150);
    const newer = broadcast(100);
    broadcast(200);
    const latest = broadcast(200);
    vi.advanceTimersByTime(350);
    if (reason === 'disconnected') game.players.get('P6').isDisconnected = true;
    if (reason === 'healthy') report('P7', latest);
    if (reason === 'stale') vi.advanceTimersByTime(500);
    for (let i = 1; i <= count; i++) {
        report(`P${i}`, (i === 1 && reason === 'steady') ? newer : older);
    }
    return { game, offer, interval };
}

it('waits for the last optional slot with three worsening receipts, then keeps every keyframe', () => {
    const { offer, interval } = risingPressure(3);
    expect(offer(150)).toBe(true);
    vi.advanceTimersByTime(80);
    expect(offer(230)).toBe(false);
    for (let i = 0; i < 6; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual(unpaced);
});

it.each(['disconnected', 'healthy', 'steady', 'stale'])(
    'does not escalate three partial reports with insufficient evidence (%s)',
    (reason) => {
        const { offer } = risingPressure(3, reason);
        expect(offer(230)).toBe(true);
    },
);

it('drains a broad incomplete pulse, then returns to ordinary moderate pacing', () => {
    const { interval } = risingPressure(6);
    for (let i = 0; i < 6; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual([136]);
});

it('keeps the normal moderate slot if a seventh reply arrives before it goes out', () => {
    const { game, offer, interval } = risingPressure(6);
    expect(offer(68)).toBe(false);
    recordSnapshotReceipt(game, 'P7', { seenSnapshot: game.snapshotSeq - 1, roundGeneration: 1, viewEpoch: 0 });
    expect(interval()).toEqual([136]);
});

it('does not reserve extra time on the usual five replies or after a full pulse', () => {
    const { interval } = risingPressure(5);
    expect(interval()).toEqual([136]);
});

it.each(['round', 'migration', 'session'])('discards the surge on a new %s', (event) => {
    const { game, offer, interval } = risingPressure(3);
    expect(offer(230)).toBe(false);
    if (event === 'round') game.roundGeneration++;
    if (event === 'migration') game.migrationEpoch++;
    if (event === 'session') game.network.matchNonce = 'other';
    expect(interval()).toEqual(unpaced);
});

function smallRepair(reason = '') {
    const { game, offer, interval } = room(4);
    for (let n = 0; n < 5; n++) {
        if (n) vi.advanceTimersByTime(250);
        expect(offer()).toBe(true);
    }
    function report(id, seenSnapshot) {
        recordSnapshotReceipt(game, id, { seenSnapshot, roundGeneration: 1, viewEpoch: 0 });
    }
    report('P3', reason === 'target severe' ? 1 : 2);
    report('P2', reason === 'target severe' ? 2 : 1);
    vi.advanceTimersByTime(50);
    game.hostResyncInputBarriers = new Map([['P3', {
        status: reason === 'ready' ? 'requirement' : 'prepare',
        roundGeneration: reason === 'old' ? 0 : 1,
        preparedAt: reason === 'advanced' ? 950 : 1050,
    }]]);
    if (reason === 'gone') game.players.get('P3').isDisconnected = true;
    vi.advanceTimersByTime(reason === 'expired' ? 450 : 50);
    report('P1', 1);
    return interval;
}

it('reserves one ping for a four-player repair when both other guests report severe delay', () => {
    const interval = smallRepair();
    for (let i = 0; i < 4; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual(unpaced);
});

it.each(['old', 'ready', 'gone', 'advanced', 'expired', 'target severe'])(
    'does not infer independent four-player pressure from a repair alone (%s)',
    (reason) => {
        expect(smallRepair(reason)()).toEqual(unpaced);
    },
);

function concurrentRepairs(reason = '') {
    const { game, offer, interval } = room(4);
    for (let n = 0; n < 6; n++) {
        if (n) vi.advanceTimersByTime(200);
        expect(offer()).toBe(true);
    }
    const report = (id, seenSnapshot) => {
        recordSnapshotReceipt(game, id, { seenSnapshot, roundGeneration: 1, viewEpoch: 0 });
    };
    report('P1', 3);
    vi.advanceTimersByTime(400);
    expect(offer()).toBe(true);
    report('P2', reason === 'only one slow' ? 5 : 4);
    game.hostResyncInputBarriers = new Map([
        ['P2', { status: 'prepare', roundGeneration: 1, preparedAt: 1390 }],
        ['P3', { status: 'prepare', roundGeneration: 1, preparedAt: 1395 }],
    ]);
    if (reason === 'old') game.hostResyncInputBarriers.get('P2').roundGeneration = 0;
    if (reason === 'different guest') {
        game.hostResyncInputBarriers.set('P1', game.hostResyncInputBarriers.get('P3'));
        game.hostResyncInputBarriers.delete('P3');
    }
    if (reason === 'one ready') game.hostResyncInputBarriers.get('P3').status = 'requirement';
    if (reason === 'gone') game.players.get('P2').isDisconnected = true;
    vi.advanceTimersByTime(150);
    report('P3', reason === 'no severe' ? 4 : 3);
    return interval;
}

it('makes room for two concurrent repairs even if a third report misses the pulse', () => {
    const interval = concurrentRepairs();
    for (let i = 0; i < 4; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual(unpaced);
});

it.each(['old', 'one ready', 'gone', 'only one slow', 'no severe', 'different guest'])(
    'requires two live repairs and broad worsening delay when one guest is silent (%s)',
    (reason) => {
        expect(concurrentRepairs(reason)()).toEqual(unpaced);
    },
);

// Desktop link 1799761903, round three, relative to host time 356000.
// All three guests fell behind, then two PREPAREs arrived between pings.
function repairsBetweenPings(reason = '') {
    const { game, offer, interval } = room(4);
    const at = (ms) => vi.advanceTimersByTime(ms - performance.now());
    for (const ms of [171, 203, 331, 600, 900]) {
        at(ms);
        expect(offer()).toBe(true);
    }
    function report(id, seenSnapshot) {
        recordSnapshotReceipt(game, id, { seenSnapshot, roundGeneration: 1, viewEpoch: 0 });
    }
    at(1144);
    report('P2', 1);
    at(1176);
    report('P3', 2);
    const thirdGuestBoard = { healthy: 5, trailing: 1, tied: 2 }[reason] ?? 3;
    if (reason !== 'missing') report('P1', thirdGuestBoard);
    at(1304);
    const first = { status: 'prepare', roundGeneration: 1, preparedAt: 1304 };
    game.hostResyncInputBarriers = new Map([['P2', first]]);
    expect(offer(100)).toBe(true);
    at(1528);
    game.hostResyncInputBarriers.set('P3', { ...first, preparedAt: 1528 });
    if (reason === 'advanced') report('P2', 3);
    if (reason === 'ready') first.status = 'requirement';
    if (reason === 'old') first.roundGeneration = 0;
    if (reason === 'gone') game.players.get('P1').isDisconnected = true;
    if (reason === 'missing start') delete first.preparedAt;
    if (reason === 'future') first.preparedAt = performance.now() + 500;
    if (reason === 'migration') game.migrationEpoch++;
    at(reason === 'expired' ? 1644 : 1531);
    return { game, offer, interval };
}

it('makes room for two new repairs before the next ping and keeps every scheduled full board', () => {
    const { offer, interval } = repairsBetweenPings();
    expect(offer(112)).toBe(false);
    for (let i = 0; i < 4; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual(unpaced);
});

it('can pause when the third guest has seen the same board as the more current recipient', () => {
    const { offer } = repairsBetweenPings('tied');
    expect(offer(112)).toBe(false);
});

it.each([
    'missing', 'healthy', 'expired', 'ready', 'old', 'gone', 'advanced',
    'missing start', 'future', 'migration', 'trailing',
])('keeps sending if a guest still needs updates or the repair evidence is incomplete (%s)', (reason) => {
    const { offer, interval } = repairsBetweenPings(reason);
    expect(offer(112)).toBe(true);
    expect(interval()).toEqual(unpaced);
});

it('does not delay a missing baseline or carry the pause across a rematch', () => {
    const { game, offer, interval } = repairsBetweenPings();
    expect(offer(112)).toBe(false);
    game.network.lastKeyframeSnapshot = null;
    expect(offer(145)).toBe(true);
    game.network.lastKeyframeSnapshot = {};
    game.roundGeneration++;
    expect(interval()).toEqual(unpaced);
});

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

// Eight seats, link 1187433563. The P2 reply is already in flight
// when P6 joins P7 waiting for the host to send their repairs.
function overlappingTransfers() {
    const test = room();
    const { game } = test;
    game.network.getNegotiatedProtocolVersion = () => '1.0.0';
    test.pulse(800);
    game.hostResyncInputBarriers = new Map([
        ['P2', {
            status: 'requirement', requestId: 'live', readyAt: performance.now(), roundGeneration: 1,
        }],
        ['P6', { status: 'prepare', roundGeneration: 1 }],
        ['P7', { status: 'prepare', roundGeneration: 1 }],
    ]);
    game.resyncTransfers = new Map([['reply', {
        steamId: 'P2', inputBarrier: { requestId: 'live', roundGeneration: 1 },
    }]]);
    return test;
}

it('leaves room for overlapping v1 repairs for one pulse, without missing a keyframe', () => {
    const { interval } = overlappingTransfers();
    for (let i = 0; i < 4; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual([136]);
});

it.each([
    ['raw frames', (g) => { g.network.getNegotiatedProtocolVersion = () => '2.0.0'; }],
    ['unknown protocol', (g) => { delete g.network.getNegotiatedProtocolVersion; }],
    ['single waiter', (g) => g.hostResyncInputBarriers.delete('P6')],
    ['departed waiter', (g) => { g.players.get('P6').isDisconnected = true; }],
    ['departed recipient', (g) => { g.players.get('P2').isDisconnected = true; }],
    ['previous round', (g) => { g.hostResyncInputBarriers.get('P2').roundGeneration = 0; }],
    ['old transfer', (g) => { g.resyncTransfers.get('reply').inputBarrier.requestId = 'old'; }],
    ['join transfer', (g) => { g.resyncTransfers.get('reply').inputBarrier = null; }],
    ['no transfer', (g) => g.resyncTransfers.clear()],
    ['expired pulse', (g) => { g.hostResyncInputBarriers.get('P2').readyAt -= 1000; }],
])('keeps sending intermediate boards during moderate delay with %s', (_, change) => {
    const { game, interval } = overlappingTransfers();
    change(game);
    expect(interval()).toEqual([136]);
});

// The final ACK of a full transfer forces another keyframe for all seven guests.
// A second player may already be waiting and the scheduled full still goes out.
function fullTransfer(count = 5) {
    const test = overlappingTransfers();
    const { game } = test;
    game.hostResyncInputBarriers.delete('P6');
    test.pulse(800, 1000, count);
    game.resyncTransfers.get('reply').boardOnly = false;
    game.hostResyncInputBarriers.get('P2').readyAt = performance.now() - 250;
    return test;
}

it('leaves room for an overdue full repair and one waiter only while a fresh majority is behind', () => {
    const { interval } = fullTransfer();
    for (let i = 0; i < 4; i++) expect(interval()).toEqual([]);
    expect(interval()).toEqual([136]);
});

it.each([
    ['one-board correction', (g) => { g.resyncTransfers.get('reply').boardOnly = true; }],
    ['unknown correction', (g) => { delete g.resyncTransfers.get('reply').boardOnly; }],
    ['just sent', (g) => { g.hostResyncInputBarriers.get('P2').readyAt = performance.now() - 100; }],
    ['no other request', (g) => g.hostResyncInputBarriers.delete('P7')],
    ['old receipt', () => vi.advanceTimersByTime(500)],
    ['departed reporter', (g) => { g.players.get('P3').isDisconnected = true; }],
    ['empty seat', (g) => { g.players.get('P7').isDisconnected = true; }],
    ['closed transfer', (g) => g.resyncTransfers.clear()],
    ['previous transfer', (g) => { g.resyncTransfers.get('reply').inputBarrier.requestId = 'old'; }],
    ['raw frames', (g) => { g.network.getNegotiatedProtocolVersion = () => '2.0.0'; }],
])('keeps sending when a single waiter lacks full-room pressure evidence (%s)', (_, change) => {
    const { game, interval } = fullTransfer();
    change(game);
    expect(interval()).toEqual([136]);
});

it('does not count the previous pulse to confirm a new full repair backlog', () => {
    const { interval } = fullTransfer(4);
    expect(interval()).toEqual([136]);
});
