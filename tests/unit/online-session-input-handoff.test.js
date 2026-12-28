import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { advanceFrames, startPlaying } from './helpers/session-play.js';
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

async function openRoom(fixed = false) {
    session = await buildSession(vi, { peerIds: ['P1', 'P2'] });
    if (fixed) session.host._transitionSimulationClock('fixed60-v1');
    await startPlaying(vi, session, { gameType: 'ffa', endCondition: 'never' });
    return session;
}

function tap(game, direction = -1) {
    expect(game.sendInput('move', { direction })).toBe(true);
}

function expectResponsive(host, player, seq) {
    expect(player.network.hostSteamId).toBe(host.localPlayerId);
    expect(player.resyncInputFrozen).toBeFalsy();
    expect(player.peerResyncInputBarrier).toBeFalsy();
    expect(player.inputHistory ?? []).toHaveLength(0);
    const seat = host.players.get('P2');
    expect(seat.lastInputSeq).toBe(seq);
    expect(seat.gameState.currentPiece.x).toBe(player.getLocalPlayer().gameState.currentPiece.x);
}

it.each(['move', 'drop'])('recovers a %s acknowledged only by the temporary host', async (command) => {
    const { host, peers: [successor, player], wire } = await openRoom();
    tap(player, 1);
    await advance(320);
    expectResponsive(host, player, 1);
    wire.partition = new Set(['H0']);
    await advance(6800);
    expect(successor.isHost).toBe(true);
    if (command === 'move') tap(player);
    else expect(player.sendInput('drop', { type: 'hard' })).toBe(true);
    await advance(700);
    expectResponsive(successor, player, 2);
    expect(host.players.get('P2').lastInputSeq).toBe(1);
    wire.partition = null;
    await advance(1600);
    expectResponsive(host, player, 2);
    expect(host.players.get('P2').gameState.piecesPlaced).toBe(command === 'drop' ? 2 : 1);
    expect(host.players.get('P2').gameState.currentPiece.x).toBe(4);
    tap(player);
    await advance(400);
    expectResponsive(host, player, 3);
    expect(host.players.get('P2').gameState.currentPiece.x).toBe(3);
});

it('repairs a successor missing a previously acknowledged command after a host crash', async () => {
    const { host, peers: [successor, player], wire } = await openRoom();
    wire.blackhole('P1');
    tap(player);
    await advance(700);
    expectResponsive(host, player, 1);
    expect(successor.players.get('P2').lastInputSeq).toBe(0);
    wire.cut('H0');
    host.cleanup();
    wire.restore('P1');
    await advance(6000);
    expect(successor.isHost).toBe(true);
    tap(player);
    await advance(1600);
    expectResponsive(successor, player, 2);
    expect(successor.players.get('P2').gameState.currentPiece.x).toBe(2);
});

it('restores fixed clock input ownership after a temporary variable clock', async () => {
    const { host, peers: [successor, player], wire } = await openRoom(true);
    expect(player._fixedTickEnabled).toBe(true);
    wire.partition = new Set(['H0']);
    await advance(6800);
    expect(player._fixedTickEnabled).toBe(false);
    tap(player);
    await advance(700);
    expectResponsive(successor, player, 1);
    wire.partition = null;
    await advance(1600);
    expect(player._fixedTickEnabled).toBe(true);
    expectResponsive(host, player, 0);
    player._activeFixedInputStamp = { simTick: player.simTick, ordinal: 1 };
    tap(player);
    player._activeFixedInputStamp = null;
    await advance(500);
    expectResponsive(host, player, 1);
});
