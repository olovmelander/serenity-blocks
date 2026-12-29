import { gzipSync, gunzipSync } from 'node:zlib';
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
