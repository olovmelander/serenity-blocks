import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from 'vitest';
import { MessageTypes } from '../../src/core/network/message-types.js';
import { PROTOCOL_V1, PROTOCOL_V2 } from '../../src/core/network/protocol-version.js';
import {
    SnapshotFrameKind,
    decodeSnapshotFrameV2,
    encodeSnapshotFrameV2,
} from '../../src/core/network/snapshot-frame-v2.js';
import { SteamNetworking } from '../../src/core/steam/steam-networking.js';

const HOST_ID = 'HOST';
const PEER_ID = 'PEER';
const MATCH_ID = 'raw-v2-match';
const MATCH_NONCE = '0123456789abcdef';

function emptyGrid() {
    return Array.from({ length: 24 }, () => Array.from({ length: 10 }, () => null));
}

function makePlayer(steamId, lastInputSeq, overrides = {}) {
    return {
        steamId,
        name: steamId,
        color: steamId === HOST_ID ? '#ff0000' : '#00ff00',
        score: 100,
        lines: 1,
        level: 1,
        frags: 0,
        isAlive: true,
        awaitingSpawn: false,
        garbagePending: 0,
        grid: emptyGrid(),
        currentPiece: null,
        nextPieces: ['I', 'O', 'T'],
        dropCounter: 0,
        dropInterval: 1000,
        garbageEntries: [],
        lockedPieces: [],
        blind: null,
        lastInputSeq,
        ...overrides,
    };
}

function makeSnapshot({
    tick,
    hostScore = 100,
    hostAck = 10,
    peerAck = 20,
    digest = '8a2bf791',
} = {}) {
    return {
        players: [
            makePlayer(HOST_ID, hostAck, { score: hostScore }),
            makePlayer(PEER_ID, peerAck),
        ],
        gamePhase: 'playing',
        roundGeneration: 17,
        migrationEpoch: 4,
        winner: null,
        timestamp: 0,
        tick,
        simTick: tick,
        snapshotSeq: tick,
        digest,
        hotPotatoState: null,
    };
}

function makeHost(hostId = HOST_ID, protocolVersion = PROTOCOL_V2) {
    const network = new SteamNetworking();
    network.mockMode = true;
    network.steamId = hostId;
    network.isHost = true;
    network.hostSteamId = hostId;
    network.matchId = MATCH_ID;
    network.matchNonce = MATCH_NONCE;
    network.broadcastChannel = { postMessage: vi.fn() };
    network.connectedPeers.set(PEER_ID, { steamId: PEER_ID });
    expect(network.lockProtocolSession(protocolVersion)).toBe(true);
    network.seedNegotiatedProtocolPeers([PEER_ID]);
    return network;
}

function makePeer(protocolVersion = PROTOCOL_V2, matchNonce = MATCH_NONCE) {
    const network = new SteamNetworking();
    network.mockMode = true;
    network.steamId = PEER_ID;
    network.isHost = false;
    network.hostSteamId = HOST_ID;
    network.matchId = MATCH_ID;
    network.matchNonce = matchNonce;
    network.broadcastChannel = { postMessage: vi.fn() };
    expect(network.lockProtocolSession(protocolVersion)).toBe(true);
    return network;
}

function broadcastKeyframeAndDelta(host) {
    const baseline = makeSnapshot({ tick: 10 });
    const current = makeSnapshot({
        tick: 11,
        hostScore: 250,
        hostAck: 11,
        peerAck: 21,
        digest: '1234abcd',
    });
    host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, baseline);
    host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, current);
    return host.broadcastChannel.postMessage.mock.calls.map(([message]) => message);
}

function appendSnapshotBodyTail(rawFrame, value = 0xa5) {
    const decoded = decodeSnapshotFrameV2(rawFrame);
    const body = new Uint8Array(decoded.body.byteLength + 1);
    body.set(decoded.body);
    body[decoded.body.byteLength] = value;
    return encodeSnapshotFrameV2({ ...decoded, body });
}

function makeJsonSnapshotEnvelope(network) {
    return {
        envelopeVersion: network.envelopeVersion,
        msgType: MessageTypes.GAME_STATE_FULL,
        matchId: network.matchId,
        matchNonce: network.matchNonce,
        hostSteamId: network.hostSteamId,
        channel: 0,
        seq: 1,
        tick: 10,
        sentAt: 1000,
        protocolVersion: PROTOCOL_V2,
        payload: makeSnapshot({ tick: 10 }),
    };
}

describe('SteamNetworking protocol-v2 raw snapshot lane', () => {
    beforeEach(() => {
        vi.spyOn(Date, 'now').mockReturnValue(1000);
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it.each([PROTOCOL_V1, PROTOCOL_V2])('keeps keyframes on cadence across clock jumps on %s', (version) => {
        vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, version);
        const send = (tick) => host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, makeSnapshot({ tick }));
        send(10);
        vi.mocked(Date.now).mockReturnValue(3601000);
        vi.advanceTimersByTime(249);
        send(11);
        expect(host.lastKeyframeSnapshot.tick).toBe(10);
        vi.mocked(Date.now).mockReturnValue(900);
        vi.advanceTimersByTime(1);
        send(12);
        expect(host.lastKeyframeSnapshot.tick).toBe(12);
        expect(host.packetStats.keyframesSent).toBe(2);
        expect(host.packetStats.deltasSent).toBe(1);
    });

    it.each([PROTOCOL_V1, PROTOCOL_V2])('paces only dispensable deltas on %s', (version) => {
        vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, version);
        const send = (tick, holdDelta = true, rosterChange = false) => {
            const snapshot = makeSnapshot({ tick, hostScore: tick });
            if (rosterChange) snapshot.players.reverse();
            host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, snapshot, { holdDelta });
        };
        send(10);
        vi.advanceTimersByTime(60);
        send(11, false);
        send(12, false);
        expect(vi.getTimerCount()).toBe(1);
        const encode = vi.spyOn(host.binaryEncoder, 'encodeDeltaSnapshot');
        send(13);
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(60);
        send(14);
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(2);
        expect(host.lastKeyframeSnapshot.tick).toBe(10);
        expect(encode).not.toHaveBeenCalled();
        send(15, false);
        expect(encode).toHaveBeenCalledTimes(1);
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(3);
        expect(host.outgoingSnapshotState.get(PEER_ID).totalSent).toBe(2);
        vi.advanceTimersByTime(130);
        send(16);
        expect(host.lastKeyframeSnapshot.tick).toBe(16);
        send(17, true, true);
        expect(host.lastKeyframeSnapshot.tick).toBe(17);
        host.forceNextSnapshotKeyframe(PEER_ID);
        send(18, true, true);
        expect(host.lastKeyframeSnapshot.tick).toBe(18);
        expect(host.packetStats.keyframesSent).toBe(4);
        expect(host.packetStats.sendFailures).toBe(0);
    });

    it('omits a large wrapped delta before base64 and clears older queued work without moving the baseline', () => {
        vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, PROTOCOL_V1);
        const send = (tick) => host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, makeSnapshot({ tick }), {
            maxWrappedDeltaBytes: 480,
        });
        send(10);
        const encode = vi.spyOn(host.binaryEncoder, 'encodeDeltaSnapshot');
        const base64 = vi.spyOn(host, '_arrayBufferToBase64');
        vi.advanceTimersByTime(60);
        encode.mockReturnValueOnce(new ArrayBuffer(480));
        send(11);
        send(12);
        expect(vi.getTimerCount()).toBe(1);
        encode.mockReturnValueOnce(new ArrayBuffer(481));
        send(13);
        expect(vi.getTimerCount()).toBe(0);
        expect(base64).toHaveBeenCalledTimes(2);
        expect(host.lastKeyframeSnapshot.tick).toBe(10);
        expect(host.packetStats.deltasSent).toBe(2);

        vi.advanceTimersByTime(60);
        send(14);
        expect(encode.mock.lastCall[1].tick).toBe(10);
        expect(host.broadcastChannel.postMessage.mock.lastCall[0].payload._delta).toBe(true);
        vi.advanceTimersByTime(130);
        send(15);
        expect(host.lastKeyframeSnapshot.tick).toBe(15);
        expect(host.packetStats.keyframesSent).toBe(2);
        expect(host.packetStats.sendFailures).toBe(0);
    });

    it('keeps the largest budgeted update below the unreliable limit with four Steam IDs', () => {
        vi.useFakeTimers({ toFake: ['performance'] });
        const ids = Array.from({ length: 4 }, (_, i) => `7656119999999999${i}`);
        const host = makeHost(ids[0], PROTOCOL_V1);
        host.matchId = '123456789012345678';
        host.sendSeqByChannel.set(1, 9999999);
        vi.mocked(Date.now).mockReturnValue(1893456000000);
        const snapshot = makeSnapshot({ tick: 10000 });
        snapshot.players = ids.map((id) => makePlayer(id, 0xffff_ffff));
        snapshot.roundGeneration = 0xffff_ffff;
        snapshot.migrationEpoch = 0xffff_ffff;
        const send = vi.spyOn(host, '_sendEnvelope');
        host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, snapshot);
        vi.spyOn(host.binaryEncoder, 'encodeDeltaSnapshot').mockReturnValueOnce(new ArrayBuffer(480));
        host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, snapshot, { maxWrappedDeltaBytes: 480 });
        expect(send).toHaveBeenCalledTimes(2);
        const [, , envelope, options] = send.mock.lastCall;
        expect(options.delivery).toBe('unreliable_no_delay');
        expect(Object.keys(envelope.payload._acks)).toEqual(ids);
        expect(host._packetByteLength(envelope)).toBeLessThanOrEqual(1200);
    });

    it.each([PROTOCOL_V1, PROTOCOL_V2])('exempts required boards and raw deltas on %s', (version) => {
        vi.useFakeTimers({ toFake: ['performance'] });
        const host = makeHost(HOST_ID, version);
        const send = (tick, reverse = false) => {
            const state = makeSnapshot({ tick });
            if (reverse) state.players.reverse();
            host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, state, { maxWrappedDeltaBytes: 1 });
        };
        send(10);
        send(11);
        expect(host.packetStats.deltasSent).toBe(version === PROTOCOL_V2 ? 1 : 0);
        send(12, true);
        host.forceNextSnapshotKeyframe(PEER_ID);
        send(13, true);
        expect(host.packetStats.keyframesSent).toBe(3);
        expect(host.lastKeyframeSnapshot.tick).toBe(13);
        expect(host.packetStats.sendFailures).toBe(0);
    });

    it('never applies binary pacing to JSON broadcasts', () => {
        const host = makeHost(HOST_ID, PROTOCOL_V1);
        host.useBinaryEncoding = false;
        host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, makeSnapshot({ tick: 10 }), { holdDelta: true });
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(1);
        expect(host.packetStats.sendFailures).toBe(0);
    });

    it.each([PROTOCOL_V1, PROTOCOL_V2])('shares packet options without sharing peer queues on %s', (version) => {
        vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, version);
        host.connectedPeers.set('P2', { steamId: 'P2' });
        host.seedNegotiatedProtocolPeers(['P2']);
        const send = vi.spyOn(host, '_sendMessage');
        const type = MessageTypes.GAME_STATE_FULL;
        const emit = (tick, options) => host.broadcastSnapshot(type, makeSnapshot({ tick }), options);
        emit(10);
        expect(send.mock.calls[0][3]).toBe(send.mock.calls[1][3]);
        expect(send.mock.calls[0][3]).toMatchObject({ channel: 0, delivery: 'reliable' });
        send.mockClear();
        emit(11, { skipPeers: ['P2'] });
        emit(12);
        expect(send).toHaveBeenCalledTimes(2);
        expect(send.mock.calls[0][0]).toBe(PEER_ID);
        expect(send.mock.calls[1][0]).toBe('P2');
        const options = send.mock.calls[1][3];
        expect(options).toMatchObject({ channel: 1, delivery: 'unreliable_no_delay' });
        expect(vi.getTimerCount()).toBe(1);
        vi.advanceTimersByTime(35);
        expect(send).toHaveBeenCalledTimes(3);
        expect(send.mock.lastCall[0]).toBe(PEER_ID);
        expect(send.mock.lastCall[3]).toBe(options);
        expect(send.mock.lastCall[2]).toBe(send.mock.calls[1][2]);
        emit(13, { skipPeers: new Set([PEER_ID]) });
        expect(send.mock.lastCall[0]).toBe('P2');
        expect(send.mock.lastCall[3]).not.toBe(options);
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([PROTOCOL_V1, PROTOCOL_V2])('drops a queued delta superseded by a keyframe on %s', (version) => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, version);
        const clock = vi.spyOn(performance, 'now');
        const send = (tick, time) => {
            vi.mocked(Date.now).mockReturnValue(time);
            clock.mockReturnValue(time);
            host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, makeSnapshot({ tick }));
        };
        send(10, 1000);
        send(11, 1223);
        send(12, 1238); // Throttled until 1256, based on the keyframe at tick 10.
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(2);
        expect(vi.getTimerCount()).toBe(1);
        send(13, 1250); // Full snapshots bypass the queue.
        expect(host.lastKeyframeSnapshot.tick).toBe(13);
        vi.advanceTimersByTime(60);
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(3);
        expect(vi.getTimerCount()).toBe(0);
        send(14, 1290);
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(4);
    });

    it('retires a queued delta only for the peer starting an authoritative download', () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const host = makeHost();
        host.connectedPeers.set('WATCH', { steamId: 'WATCH' });
        host.seedNegotiatedProtocolPeers(['WATCH']);
        broadcastKeyframeAndDelta(host);
        host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, makeSnapshot({ tick: 12 }));
        expect(vi.getTimerCount()).toBe(2);
        host.broadcastChannel.postMessage.mockClear();
        host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, makeSnapshot({ tick: 13 }), {
            skipPeers: new Set([PEER_ID]),
        });
        vi.advanceTimersByTime(60);
        expect(host.broadcastChannel.postMessage).toHaveBeenCalledTimes(1);
        expect(host.broadcastChannel.postMessage.mock.calls[0][0].to).toBe('WATCH');
        expect(vi.getTimerCount()).toBe(0);
    });

    it('emits a compact raw keyframe/delta without session constants or JSON payload', () => {
        const host = makeHost();
        const [keyframeMessage, deltaMessage] = broadcastKeyframeAndDelta(host);
        const keyframe = decodeSnapshotFrameV2(keyframeMessage.rawFrame);
        const delta = decodeSnapshotFrameV2(deltaMessage.rawFrame);

        expect(keyframe).toMatchObject({
            kind: SnapshotFrameKind.FULL,
            logicalChannel: 0,
            roundGeneration: 17,
            migrationEpoch: 4,
            acknowledgements: [10, 20],
        });
        expect(delta).toMatchObject({
            kind: SnapshotFrameKind.DELTA,
            logicalChannel: 1,
            digest: '1234abcd',
            acknowledgements: [11, 21],
        });
        expect(deltaMessage.rawFrame.byteLength).toBeLessThanOrEqual(80);
        expect(deltaMessage).not.toHaveProperty('matchNonce');
        expect(deltaMessage).not.toHaveProperty('protocolVersion');
        expect(deltaMessage).not.toHaveProperty('payload');
        expect(host.getPacketStats()).toMatchObject({
            snapshotDeltaWireBytesSent: {
                count: 1,
                p95: deltaMessage.rawFrame.byteLength,
            },
            snapshotPayloadBytesSent: { count: 2, p50: delta.body.byteLength },
        });
    });

    it('sustains four-player board refresh through large bursts and lost intermediate updates', () => {
        vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, PROTOCOL_V1);
        const peer = makePeer(PROTOCOL_V1);
        const received = [];
        peer.on(MessageTypes.GAME_STATE_FULL, ({ data }) => received.push(data));
        host.connectedPeers.set('P2', { steamId: 'P2' });
        host.connectedPeers.set('P3', { steamId: 'P3' });
        host.seedNegotiatedProtocolPeers(['P2', 'P3']);
        const send = host.broadcastChannel.postMessage;
        const offer = (tick, burst = false) => {
            const state = makeSnapshot({ tick, hostScore: tick, peerAck: tick });
            state.players.push(makePlayer('P2', tick), makePlayer('P3', tick));
            if (burst) {
                for (const p of state.players) {
                    for (let row = 16; row < 24; row++) {
                        for (let x = 0; x < 9; x++) {
                            p.grid[row][x] = { type: 'garbage', color: x % 2 ? '#f00f00' : '#00c0ff' };
                        }
                    }
                }
            }
            send.mockClear();
            host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, state, { maxWrappedDeltaBytes: 480 });
            vi.advanceTimersByTime(34);
            return send.mock.calls.map(([packet]) => packet);
        };
        for (let tick = 8; tick <= 256; tick += 8) {
            const keyframes = offer(tick);
            expect(keyframes.map((m) => m.channel)).toEqual([0, 0, 0]);
            peer.handleMockP2PMessage(structuredClone(keyframes[0]));
            expect(received.at(-1).tick).toBe(tick);
            for (let slot = 1; slot < 8; slot++) {
                const burst = slot >= 2 && slot <= 5;
                const updates = offer(tick + slot, burst);
                if (burst) {
                    expect(updates).toHaveLength(0);
                    continue;
                }
                expect(updates.map((m) => m.channel)).toEqual([1, 1, 1]);
                if (slot !== 7) continue; // Lose both earlier deltas.
                peer.handleMockP2PMessage(structuredClone(updates[0]));
                const latest = received.at(-1);
                expect(latest.tick).toBe(tick + slot);
                expect(latest.players[0].score).toBe(tick + slot);
                expect(latest.players[1].lastInputSeq).toBe(tick + slot);
            }
        }
        expect(received).toHaveLength(64);
        expect(host.packetStats.sendFailures).toBe(0);
        expect(vi.getTimerCount()).toBe(0);
    });

    it.each([PROTOCOL_V1, PROTOCOL_V2])('hands off only fresh delta boards on %s', (version) => {
        vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
        const host = makeHost(HOST_ID, version);
        const peer = makePeer(version);
        const received = [];
        peer.on(MessageTypes.GAME_STATE_FULL, (message) => received.push(message.data));
        const send = (tick, type) => {
            const state = makeSnapshot({ tick });
            state.players[0].grid[23][2] = { type };
            state.players[1].grid[23][3] = { type: 'T' };
            state.players[0].currentPiece = {
                type: 'I', x: 2, y: 1, rotation: 1,
            };
            host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, state);
            peer.handleMockP2PMessage(structuredClone(host.broadcastChannel.postMessage.mock.lastCall[0]));
            vi.advanceTimersByTime(60);
            return received.at(-1).players;
        };
        send(10, 'L');
        const key = peer.incomingSnapshotBaselines.get(HOST_ID);
        const saved = structuredClone(key);
        const decode = vi.spyOn(peer.binaryDecoder, 'decodeDeltaSnapshot');
        const [changed, stable] = send(11, 'O');
        const raw = decode.mock.results[0].value.players;
        expect(changed.grid).toBe(raw[0].grid);
        expect(changed.lockedPieces).toBe(raw[0].lockedPieces);
        expect(stable.grid).not.toBe(raw[1].grid);
        expect(stable.lockedPieces).not.toBe(raw[1].lockedPieces);
        const shape = structuredClone(changed.currentPiece.shape);
        for (const board of [changed, stable]) {
            board.lockedPieces[0].shape[0][0] = 9;
            board.grid[23].find(Boolean).color = '#123456';
        }
        changed.currentPiece.shape[0][0] = 9;
        expect(key).toEqual(saved);
        const [next, other] = send(12, 'L');
        expect(received.map((state) => state.tick)).toEqual([10, 11, 12]);
        expect(next.currentPiece.shape).toEqual(shape);
        expect(next.grid).toEqual(saved.players[0].grid);
        expect(other.grid).toEqual(saved.players[1].grid);
        expect(other.lockedPieces).toEqual(saved.players[1].lockedPieces);
    });

    it.each(['real', 'mock'])('round-trips keyframe then delta through the %s ingress', (mode) => {
        const host = makeHost();
        const messages = broadcastKeyframeAndDelta(host);
        const peer = makePeer();
        const received = [];
        peer.on(MessageTypes.GAME_STATE_FULL, (message) => received.push(message.data));

        for (const message of messages) {
            const cloned = structuredClone(message);
            if (mode === 'mock') {
                peer.handleMockP2PMessage(cloned);
            } else {
                peer.handleP2PPacket({
                    steamId: HOST_ID,
                    data: cloned.rawFrame,
                    wireBytes: cloned.rawFrame.byteLength,
                });
            }
        }

        expect(received).toHaveLength(2);
        expect(received[1]).toMatchObject({
            tick: 11,
            roundGeneration: 17,
            migrationEpoch: 4,
            digest: '1234abcd',
        });
        expect(received[1].players.map((player) => player.lastInputSeq)).toEqual([11, 21]);
        expect(received[1].players[0].score).toBe(250);
        expect(peer.incomingSnapshotBaselines.get(HOST_ID).tick).toBe(10);
        expect(peer.getPacketStats()).toMatchObject({
            keyframesReceived: 1,
            deltasReceived: 1,
            deltaDecodeFailures: 0,
            resyncRequestsSent: 0,
            snapshotDeltaWireBytesReceived: {
                count: 1,
                p95: messages[1].rawFrame.byteLength,
            },
        });
    });

    it('rejects JSON snapshots in v2 and raw snapshots in v1', () => {
        const v2Peer = makePeer();
        const v2Handler = vi.fn();
        v2Peer.on(MessageTypes.GAME_STATE_FULL, v2Handler);
        v2Peer.handleP2PPacket({
            steamId: HOST_ID,
            data: makeJsonSnapshotEnvelope(v2Peer),
        });
        expect(v2Handler).not.toHaveBeenCalled();
        expect(v2Peer.getPacketStats().validationFailures).toBe(1);

        const v2Host = makeHost();
        expect(v2Host.sendP2PMessage(
            PEER_ID,
            MessageTypes.GAME_STATE_FULL,
            makeSnapshot({ tick: 10 }),
        )).toBe(false);
        expect(v2Host.broadcastChannel.postMessage).not.toHaveBeenCalled();

        const [rawMessage] = broadcastKeyframeAndDelta(makeHost());
        const v1Peer = makePeer(PROTOCOL_V1);
        const v1Handler = vi.fn();
        v1Peer.on(MessageTypes.GAME_STATE_FULL, v1Handler);
        v1Peer.handleP2PPacket({ steamId: HOST_ID, data: rawMessage.rawFrame });
        expect(v1Handler).not.toHaveBeenCalled();
        expect(v1Peer.getPacketStats().validationFailures).toBe(1);
    });

    it('rejects previous-session, duplicate, malformed, and wrong-authority raw frames', () => {
        const [rawMessage] = broadcastKeyframeAndDelta(makeHost());

        const previousSessionPeer = makePeer(PROTOCOL_V2, 'different-session');
        previousSessionPeer.handleP2PPacket({ steamId: HOST_ID, data: rawMessage.rawFrame });
        expect(previousSessionPeer.incomingSnapshotBaselines.size).toBe(0);
        expect(previousSessionPeer.getPacketStats().validationFailures).toBe(1);

        const livePeer = makePeer();
        const handler = vi.fn();
        livePeer.on(MessageTypes.GAME_STATE_FULL, handler);
        livePeer.handleP2PPacket({ steamId: HOST_ID, data: rawMessage.rawFrame });
        livePeer.handleP2PPacket({ steamId: HOST_ID, data: rawMessage.rawFrame });
        expect(handler).toHaveBeenCalledOnce();
        expect(livePeer.getPacketStats().validationFailures).toBe(1);

        const malformedPeer = makePeer();
        malformedPeer.handleP2PPacket({
            steamId: HOST_ID,
            data: Uint8Array.of(0x53, 0x42, 0x53, 0x46, 2),
        });
        expect(malformedPeer.getPacketStats().decodeFailures).toBe(1);
        expect(malformedPeer.incomingSnapshotBaselines.size).toBe(0);

        const forgedPeer = makePeer();
        forgedPeer.handleP2PPacket({ steamId: 'EVIL', data: rawMessage.rawFrame });
        expect(forgedPeer.incomingSnapshotBaselines.size).toBe(0);
        expect(forgedPeer.getPacketStats().roleValidationDropsByType)
            .toMatchObject({ [MessageTypes.GAME_STATE_FULL]: 1 });
    });

    it('rejects tailed SBNE and SBND bodies after valid raw-frame decoding', () => {
        const [keyframeMessage, deltaMessage] = broadcastKeyframeAndDelta(makeHost());

        const keyframePeer = makePeer();
        const keyframeHandler = vi.fn();
        keyframePeer.on(MessageTypes.GAME_STATE_FULL, keyframeHandler);
        keyframePeer.handleP2PPacket({
            steamId: HOST_ID,
            data: appendSnapshotBodyTail(keyframeMessage.rawFrame),
        });

        expect(keyframeHandler).not.toHaveBeenCalled();
        expect(keyframePeer.incomingSnapshotBaselines.size).toBe(0);
        expect(keyframePeer.getPacketStats()).toMatchObject({
            decodeFailures: 1,
            deltaDecodeFailures: 0,
            resyncRequestsSent: 0,
        });

        const deltaPeer = makePeer();
        const deltaHandler = vi.fn();
        deltaPeer.on(MessageTypes.GAME_STATE_FULL, deltaHandler);
        deltaPeer.handleP2PPacket({
            steamId: HOST_ID,
            data: keyframeMessage.rawFrame,
        });
        deltaPeer.handleP2PPacket({
            steamId: HOST_ID,
            data: appendSnapshotBodyTail(deltaMessage.rawFrame),
        });

        expect(deltaHandler).toHaveBeenCalledOnce();
        expect(deltaPeer.incomingSnapshotBaselines.get(HOST_ID).tick).toBe(10);
        // One bad delta waits for the next keyframe; only a long undecodable run asks
        // the host for an exact resync.
        expect(deltaPeer.getPacketStats()).toMatchObject({
            decodeFailures: 1,
            deltaDecodeFailures: 1,
            resyncRequestsSent: 0,
        });
        expect(deltaPeer.undecodableDeltaRuns.get(HOST_ID)).toBe(1);
    });

    it('does not advance the host baseline when strict v2 metadata cannot be framed', () => {
        const host = makeHost();
        const invalid = makeSnapshot({ tick: 10 });
        invalid.players[0].lastInputSeq = undefined;

        host.broadcastSnapshot(MessageTypes.GAME_STATE_FULL, invalid);

        expect(host.broadcastChannel.postMessage).not.toHaveBeenCalled();
        expect(host.lastKeyframeSnapshot).toBeNull();
        expect(host.getPacketStats().sendFailures).toBe(1);
    });

    it('keeps an explicitly selected v2 session when match identity refreshes', () => {
        const host = makeHost();

        expect(host.lockProtocolSession()).toBe(true);
        expect(host.refreshMatchSession()).toMatchObject({ protocolVersion: PROTOCOL_V2 });
        expect(host.sessionProtocolVersion).toBe(PROTOCOL_V2);
    });

    it('preserves the codec across migration and rejects a queued old-host frame', () => {
        const newHostMessage = broadcastKeyframeAndDelta(makeHost('NEW_HOST'))[0];
        const oldHostMessage = broadcastKeyframeAndDelta(makeHost(HOST_ID))[0];
        const peer = makePeer();
        peer.hostSteamId = 'NEW_HOST';
        const handler = vi.fn();
        peer.on(MessageTypes.GAME_STATE_FULL, handler);

        peer.handleP2PPacket({ steamId: 'NEW_HOST', data: newHostMessage.rawFrame });
        peer.handleP2PPacket({ steamId: HOST_ID, data: oldHostMessage.rawFrame });

        expect(handler).toHaveBeenCalledOnce();
        expect(peer.incomingSnapshotBaselines.has('NEW_HOST')).toBe(true);
        expect(peer.incomingSnapshotBaselines.has(HOST_ID)).toBe(false);
        expect(peer.sessionProtocolVersion).toBe(PROTOCOL_V2);
        expect(peer.getPacketStats().roleValidationDropsByType)
            .toMatchObject({ [MessageTypes.GAME_STATE_FULL]: 1 });
    });
});
