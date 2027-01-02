import { expect, it } from 'vitest';
import { seededRandom } from '../../src/utils/helpers.js';
import { buildStateSnapshot, calculateStateDigest } from '../../src/core/multiplayer/ffa/snapshot-codec.js';

// Preserve the original wire digest independently of the streaming implementation.
function referenceDigest(sorted) {
    const text = sorted.map((p) => [
        p.steamId, String(p.score), String(p.lines), String(p.frags), p.isAlive ? 1 : 0, String(p.garbagePending),
    ].join(':')).join('|');
    let hash = 5381;
    for (let i = 0; i < text.length; i++) hash = (((hash << 5) + hash) + text.charCodeAt(i)) | 0;
    return (hash >>> 0).toString(16);
}

it('preserves the digest and positional order across shuffled snapshots and legacy partial stats', () => {
    const rand = seededRandom(11953);
    const ids = ['76561199820314211', 'P2', 'P10', 'host', 'guest:3', 'Å|7', 'guest🎮', 'Z'];
    for (let i = 0; i < 180; i++) {
        const players = ids.slice(0, i % 9).map((steamId, index) => ({
            steamId,
            score: Math.floor(rand() * 1e10),
            lines: index % 2 ? undefined : i * index,
            frags: index - 3,
            isAlive: rand() < 0.5,
            garbagePending: Math.floor(rand() * 25),
        }));
        for (let n = players.length - 1; n > 0; n--) {
            const j = Math.floor(rand() * (n + 1));
            [players[j], players[n]] = [players[n], players[j]];
        }
        const ordered = [...players].sort((a, b) => a.steamId.localeCompare(b.steamId));
        expect(calculateStateDigest(players)).toBe(referenceDigest(ordered));
        expect(players).toEqual(ordered);
    }
});

it('keeps the correct acknowledgement and settled pieces with each sorted player', () => {
    const players = new Map(['P2', 'P1', 'P3'].map((id, i) => [id, {
        name: id,
        isAlive: true,
        lastInputSeq: 13 + i,
        frags: i,
        garbageQueue: { entries: [], getTotalLines: () => i },
        gameState: {
            score: 100 * i,
            lines: 2 * i,
            lockedPieces: [{
                x: i, y: 1, shape: [[1]], shapeKey: 'T', color: '#ffffff',
            }],
        },
    }]));
    const complete = buildStateSnapshot({ players });
    const compact = buildStateSnapshot({ players }, true);
    expect(complete.players.map((p) => [p.steamId, p.lastInputSeq, p.lockedPieces[0].x]))
        .toEqual([['P1', 14, 1], ['P2', 13, 0], ['P3', 15, 2]]);
    expect(compact.players).toEqual(complete.players.map((p) => ({ ...p, lockedPieces: [] })));
    expect(compact.digest).toBe(referenceDigest(complete.players));
    expect([...players.keys()]).toEqual(['P2', 'P1', 'P3']);
});
