import {
    afterEach, beforeEach, expect, it, vi,
} from 'vitest';
import { getGhostLandingY } from '../../src/core/game.js';
import { pieceSequenceKey } from '../../src/core/multiplayer/ffa/peer-board-agreement.js';
import { routeFfaResync } from '../../src/core/multiplayer/ffa/resync-request-handler.js';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { PROTOCOL_V1, PROTOCOL_V2 } from '../../src/core/network/protocol-version.js';
import { SteamNetworking } from '../../src/core/steam/steam-networking.js';
import { seededRandom } from '../../src/utils/helpers.js';
import { advanceFrames, startPlaying } from './helpers/session-play.js';
import { buildSession, disposeSession, installSessionDom } from './helpers/session-wire.js';

// Schedule by message role, not by packet index. An extra READY must not
// change the delivery time of a queued original or a subsequent correction.
const cases = [
    {
        name: 'confirmed drop', seats: 4, fence: 6, prepare: 96,
    },
    {
        name: 'expired steering', seats: 8, fence: 4, prepare: 32,
    },
    {
        name: 'pending drop', seats: 4, fence: 4, prepare: 48,
    },
];
const schedules = [
    {
        delay: 160, backlog: 640, lost: 1, resend: 0,
    },
    {
        delay: 80, backlog: 960, lost: 2, resend: 320,
    },
];
if (import.meta.env.MODE === 'recovery') {
    for (const delay of [80, 160, 240]) {
        for (const backlog of [0, 320, 640, 960]) {
            for (const lost of [0, 1, 2, 3]) {
                for (const resend of [0, 320]) {
                    if (!schedules.some((s) => s.delay === delay && s.backlog === backlog
                        && s.lost === lost && s.resend === resend)) {
                        schedules.push({
                            delay, backlog, lost, resend,
                        });
                    }
                }
            }
        }
    }
}

let session;
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    vi.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    installSessionDom(vi);
    vi.stubGlobal('requestAnimationFrame', (callback) => setTimeout(() => callback(performance.now()), 16));
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(4001));
    vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
    if (session) disposeSession(session);
    session = null;
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

// SessionWire serializes as JSON. Preserve only the raw frame bytes across
// that boundary so the actual v2 encoder and decoder still run on both ends.
function carryBinaryFrame(network) {
    const send = network.broadcastChannel.postMessage;
    network.broadcastChannel.postMessage = (m) => send(m.rawFrame == null
        ? m : { ...m, rawFrame: Buffer.from(m.rawFrame).toString('base64') });
    const receive = network.handleMockP2PMessage.bind(network);
    network.handleMockP2PMessage = (m) => receive(m.rawFrame == null
        ? m : { ...m, rawFrame: new Uint8Array(Buffer.from(m.rawFrame, 'base64')) });
}

async function play(protocol, scenario, schedule) {
    const { seats, fence, prepare } = scenario;
    const {
        delay, backlog, lost, resend,
    } = schedule;
    const confirmed = scenario.name === 'confirmed drop';
    const expired = scenario.name === 'expired steering';
    const lock = SteamNetworking.prototype.lockProtocolSession;
    vi.spyOn(SteamNetworking.prototype, 'lockProtocolSession').mockImplementation(function choose(version) {
        return lock.call(this, version ?? (this.isHost ? protocol : undefined));
    });
    session = await buildSession(vi, { peerIds: Array.from({ length: seats - 1 }, (_, i) => `P${i + 1}`) });
    const { host, peers, wire } = session;
    for (const game of [host, ...peers]) {
        expect(game.network.getNegotiatedProtocolVersion()).toBe(protocol);
        if (protocol === PROTOCOL_V2) carryBinaryFrame(game.network);
    }
    await startPlaying(vi, session, {
        gameType: 'ffa', endCondition: 'never', startLevel: 1, maxPlayers: 8,
    }, 1);
    if (protocol === PROTOCOL_V2) expect(wire.count('steam:raw-snapshot-v2')).toBeGreaterThan(0);
    const [guest] = peers;
    const id = guest.localPlayerId;
    const remote = host.players.get(id);
    for (const state of [remote.gameState, guest.getLocalPlayer().gameState]) {
        state.currentPiece.y = getGhostLandingY(state);
    }
    await advanceFrames(vi, wire, expired ? 416 : 32);
    expect(remote.gameState).toMatchObject({ isGrounded: true, piecesPlaced: 1 });
    const apply = vi.spyOn(guest, '_applyResyncState');
    const record = vi.spyOn(host, '_recordNetEvent');
    const queue = [];
    let guestTail = 0;
    let hostTail = 0;
    let originals = 0;
    let fast = 0;
    let reliable = 0;
    let repairs = 0;
    let now = 0;

    function schedulePacket(packet) {
        const message = JSON.parse(packet.serialized);
        const type = message.msgType || message.type;
        let due = now;
        if (message.from === id && packet.targetId === host.localPlayerId) {
            if (type === MessageTypes.GAME_STATE_RESYNC_READY) {
                expect(message.payload.inputFence).toBe(fence);
                if (message.channel === 1) {
                    fast++;
                    if (fast <= lost) return;
                } else reliable++;
                due += delay;
            }
            if (message.channel === 0) {
                if (type === MessageTypes.GAME_INPUT_BATCH && !now) {
                    originals++;
                    if (confirmed) due = 32;
                    else if (expired) due = prepare + 224 + (originals === 1 ? 0 : backlog);
                    else due = prepare + backlog;
                } else if (type === MessageTypes.GAME_INPUT_BATCH || type === MessageTypes.GAME_STATE_RESYNC_READY) {
                    due = Math.max(due, prepare + backlog);
                }
                guestTail = Math.max(due, guestTail);
                due = guestTail;
            }
        }
        if (message.from === host.localPlayerId && packet.targetId === id) {
            if (type === MessageTypes.GAME_STATE_RESYNC_PREPARE && !now) due = prepare;
            if (type === MessageTypes.GAME_STATE_RESYNC) {
                repairs++;
                due += delay + (repairs === 1 ? resend : 0);
            }
            if (type === MessageTypes.GAME_STATE_FULL || type === 'steam:raw-snapshot-v2') {
                const blackout = prepare + (expired ? 640 : 32);
                if (now < blackout && message.channel !== 0) return;
                due = Math.max(now, blackout);
            }
            if (message.channel === 0) {
                hostTail = Math.max(due, hostTail);
                due = hostTail;
            }
        }
        queue.push({ due, message, endpoint: packet.endpoint });
        if (scenario.name === 'pending drop' && type === MessageTypes.GAME_STATE_RESYNC_READY
            && message.channel === 1 && fast === lost + 1) {
            // Deliver the first surviving fast reply again after the reliable traffic can catch up.
            queue.push({ due: due + 320, message: JSON.parse(packet.serialized), endpoint: packet.endpoint });
        }
    }

    function drain() {
        const arrived = (entry) => entry.due <= now;
        let budget = 5000;
        while (budget > 0) {
            wire.pending.splice(0).forEach(schedulePacket);
            const next = queue.findIndex(arrived);
            if (next < 0) break;
            const { endpoint, message } = queue.splice(next, 1)[0];
            endpoint.handleMockP2PMessage(message);
            budget--;
        }
        if (!budget) throw new Error('Recovery traffic did not settle');
        if (now === prepare) expect(guest.resyncInputFrozen).toBe(true);
        now += 16;
    }

    for (let i = 1; i <= fence; i++) {
        let accepted;
        if (!expired && i === fence) accepted = guest.sendInput('drop', { type: 'hard' });
        else if (scenario.name === 'pending drop' && i === 1) {
            accepted = guest.sendInput('rotate', { direction: 'right' });
        } else accepted = guest.sendInput('move', { direction: i % 2 ? -1 : 1 });
        expect(accepted).toBe(true);
        guest.flushInputBatch();
    }
    expect(routeFfaResync(host, id, 'desync_detected')).toBe(true);
    drain();
    await advanceFrames(vi, { drain }, 2912);
    expect(originals).toBe(fence);
    expect(fast).toBeGreaterThan(0);
    expect(reliable).toBeGreaterThan(0);
    expect(repairs).toBeGreaterThan(0);
    expect(queue).toHaveLength(0);
    expect(apply).toHaveBeenCalledOnce();
    expect(guest.resyncInputFrozen).toBe(false);
    expect(guest.peerResyncInputBarrier).toBeNull();
    expect(host.hostResyncInputBarriers.size).toBe(0);
    expect(host.resyncTransfers.size).toBe(0);
    expect(remote.lastInputSeq).toBe(fence);
    const local = guest.getLocalPlayer();
    expect(local.lastInputSeq).toBe(fence);
    expect(remote.gameState.lockedPieces).toHaveLength(1);
    expect(local.gameState.boardGrid).toEqual(remote.gameState.boardGrid);
    expect(local.gameState.score).toBe(remote.gameState.score);
    expect(pieceSequenceKey(local.gameState)).toBe(pieceSequenceKey(remote.gameState));
    const rejected = record.mock.calls.filter(([name, data]) => name === 'input_rejected'
        && data.steamId === id && data.reason === 'stale_placement').map(([, data]) => data.seq);
    expect(new Set(rejected).size).toBe(rejected.length);
}

for (const protocol of [PROTOCOL_V1, PROTOCOL_V2]) {
    for (const scenario of cases) {
        it.each(schedules)(
            `${protocol} ${scenario.name}, delay $delay, backlog $backlog, lost $lost, resend $resend`,
            (schedule) => play(protocol, scenario, schedule),
        );
    }
}
