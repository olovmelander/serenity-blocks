import { gzipSync, gunzipSync } from 'node:zlib';
import { gzipSync as gzipWithOptions } from 'fflate';
import { describe, expect, it } from 'vitest';
import { seededRandom } from '../../src/utils/helpers.js';
import { crc32 } from '../../src/core/multiplayer/ffa/resync-coordinator.js';
import { compressRecovery, decompressRecovery } from '../../src/core/multiplayer/ffa/resync-compression.js';

const decode = (bytes) => decompressRecovery(bytes, true, crc32);

describe('bounded live recovery compression', () => {
    it('round-trips an exact UTF-8 envelope, including offset views, against independent gzip', () => {
        const plain = Buffer.from(JSON.stringify({ lobby: '☃ Å', rows: Array(5000).fill([0, 0, 'I', 'J']) }));
        const compressed = compressRecovery(plain);
        expect(compressed.length).toBeLessThan(plain.length / 2);
        expect(gunzipSync(compressed).equals(plain)).toBe(true);
        const view = Buffer.concat([Buffer.alloc(7), gzipSync(plain)]).subarray(7);
        expect(plain.equals(decode(view))).toBe(true);
        expect(decompressRecovery(plain, false, crc32)).toBe(plain);
        expect(() => decompressRecovery(view, false, crc32)).toThrow();
    });

    it('keeps a dense eight-board repair under the gzip limit without changing any decoded bytes', () => {
        // Synthetic fragmentation stress, including different cell and piece representations.
        const random = seededRandom(15);
        const colors = ['#00ffff', '#0088ee', '#ffaa00', '#ffff00', '#00ff00', '#bb00ff', '#ff0000'];
        const players = Array.from({ length: 8 }, (_, seat) => {
            const boardGrid = Array.from({ length: 24 }, () => Array(10).fill(null));
            const lockedPieces = [];
            for (let y = 23; y >= 0; y--) {
                for (let x = 0; x < 10; x++) {
                    if (random() < 0.1) continue;
                    const id = Math.floor(random() * 1000000);
                    const type = 'IJLOSTZ'[Math.floor(random() * 7)];
                    const cell = { color: colors['IJLOSTZ'.indexOf(type)], id, type };
                    boardGrid[y][x] = cell;
                    lockedPieces.push({
                        x, y, shape: [[1]], type, shapeKey: type, color: cell.color, pieceId: id,
                    });
                }
            }
            return { steamId: `P${seat}`, gameState: { boardGrid, lockedPieces } };
        });
        const plain = Buffer.from(JSON.stringify({ sidecar: { players } }));
        expect(plain.length).toBeGreaterThan(128 * 1024);
        expect(plain.length).toBeLessThanOrEqual(256 * 1024);
        const previous = gzipWithOptions(plain, { level: 1, mem: 0, mtime: 0 });
        expect(previous.length).toBeGreaterThan(32 * 1024);
        const compressed = compressRecovery(plain);
        expect(compressed.length).toBeLessThanOrEqual(32 * 1024);
        expect(gunzipSync(compressed).equals(plain)).toBe(true);
        expect(plain.equals(decode(compressed))).toBe(true);
    });

    it('keeps incompressible, oversized or excessively large compressed transfers plain', () => {
        const random = seededRandom(15);
        const bytes = Uint8Array.from({ length: 40000 }, () => Math.floor(random() * 256));
        const large = new Uint8Array(256 * 1024 + 1);
        for (const plain of [bytes, large, Buffer.concat([bytes, bytes])]) {
            expect(compressRecovery(plain)).toBe(plain);
        }
        expect(() => decode(gzipSync(bytes))).toThrow();
        expect(() => decode(gzipSync(large))).toThrow();
        expect(decode(compressRecovery(large.subarray(1))).length).toBe(256 * 1024);
    });

    it('rejects optional fields, damaged checksums and incorrect decoded lengths', () => {
        const plain = Buffer.alloc(24000, 42);
        const valid = gzipSync(plain);
        for (const offset of [1, 2, 3, valid.length - 8, valid.length - 4]) {
            const malformed = Buffer.from(valid);
            malformed[offset] ^= 1;
            expect(() => decode(malformed)).toThrow();
        }
        expect(() => decode(valid.subarray(0, 15))).toThrow();
        // A forged trailer matching a valid prefix must not hide a longer stream.
        const prefix = plain.subarray(0, 16000);
        valid.writeUInt32LE(crc32(prefix), valid.length - 8);
        valid.writeUInt32LE(prefix.length, valid.length - 4);
        expect(() => decode(valid)).toThrow();
    });
});
