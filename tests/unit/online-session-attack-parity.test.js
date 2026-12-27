import {
    afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { advanceFrames, startPlaying, dropAtColumn } from './helpers/session-play.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { seededRandom } from '../../src/utils/helpers.js';
import {
    buildSession, disposeSession, installSessionDom,
} from './helpers/session-wire.js';

let session;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(5630));
});

afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const advance = (ms) => advanceFrames(vi, session.wire, ms);

function dropSequence(games, columns, interval) {
    return columns.reduce((previous, x) => previous.then(() => {
        for (const game of games) dropAtColumn(game, x);
        return advance(interval);
    }), Promise.resolve());
}

describe('online attack parity with independent production loops', () => {
    it.each(['H0', 'P1'])('routes the clear and its garbage settle once each for %s', async (id) => {
        session = await buildSession(vi, { peerIds: ['P1', 'P2', 'P3'] });
        const { host, peers } = session;
        const games = [host, ...peers];
        const target = games.find((game) => game.localPlayerId === id);
        await startPlaying(vi, session, { endCondition: 'never', maxPlayers: 8 });

        // Seed 1630 opens with six O pieces. Leave a central well, then let
        // everyone else clear first to queue six incoming rows for this seat.
        await dropSequence(games, [0, 2, 6, 8], 400);
        for (const game of games) if (game !== target) dropAtColumn(game, 4);
        await advance(2000);
        expect(target.players.get(id).garbageQueue.getTotalLines()).toBe(6);

        dropAtColumn(target, 4);
        await advance(2000);

        // A perfect double sends two per opponent, then a settle on the
        // very same placement completes two more rows and sends one each.
        for (const game of games) {
            expect(game.players.get(id)).toMatchObject({
                gameState: { score: 4100, lines: 4 },
                attacksSent: 2,
                attackLinesSent: 9,
            });
        }
        expect(host._attackRequestDrops || 0).toBe(0);
    });

    it('credits a Hot Potato pass and an attack between holders without announcing garbage', async () => {
        session = await buildSession(vi);
        const { host, peers, wire } = session;
        const config = {
            endCondition: 'never', maxPlayers: 8, attackStyle: 'hot_potato', hotPotato: true,
        };
        await startPlaying(vi, session, config);
        const send = vi.spyOn(host.network, 'broadcastToAll');
        const holder = peers.find((game) => game.localPlayerId === 'P2');
        await dropSequence([holder], [4, 0, 2, 6, 8], 368);
        await advance(500);
        expect(host.hotPotatoState).toMatchObject({ holder: null, lastHolder: 'P2' });
        host.sendGarbageAttack({
            totalLines: 3, depth: 3, comboStages: 1, holeMask: [[0], [9], [1]],
        });
        wire.pending.push(...wire.pending);
        wire.drain();
        await advance(2000);
        expect(send.mock.calls.filter(([type]) => type === MessageTypes.GAME_GARBAGE_SENT)).toHaveLength(0);
        for (const game of [host, ...peers]) {
            expect(game.players.get('P2').gameState.score).toBe(3550);
            for (const id of ['H0', 'P2']) {
                expect(game.players.get(id)).toMatchObject({ attacksSent: 1, attackLinesSent: 0 });
            }
        }
    });
});
