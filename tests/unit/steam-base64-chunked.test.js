// @ts-nocheck
/**
 * P0-6 (ONLINE_MP_PERFORMANCE_REVIEW_2026-07-18 §2.4) — chunked base64.
 *
 * The host base64-wraps every snapshot inside the frame callback on the default (protocol-v1)
 * wire. The old encoder appended one char per byte (O(n) string growth per broadcast). The
 * chunked version must produce BYTE-IDENTICAL output to the naive per-byte reference across
 * empty, sub-chunk, exact-chunk-boundary, and multi-chunk sizes.
 */
import {
    afterEach, describe, it, expect, vi,
} from 'vitest';
import { SteamNetworking } from '../../src/core/steam/steam-networking.js';
import { decodeBase64, encodeBase64 } from '../../src/core/multiplayer/ffa/resync-coordinator.js';

// The encoder uses no instance state — invoke the prototype method against a bare object so we
// don't run the (side-effectful) constructor.
const encode = (buffer) => SteamNetworking.prototype._arrayBufferToBase64.call(null, buffer);
const decode = (text) => SteamNetworking.prototype._base64ToArrayBuffer.call(null, text);

/** The original one-char-per-byte implementation, kept here as the equivalence oracle. */
function naiveBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
}

function buildBytes(n) {
    const bytes = new Uint8Array(n);
    for (let i = 0; i < n; i++) bytes[i] = (i * 31 + 7) & 0xff; // deterministic spread across 0..255
    return bytes.buffer;
}

describe('Steam snapshot byte conversion', () => {
    function installByteMethods(write, read) {
        class TestBytes extends Uint8Array {}
        TestBytes.prototype.toBase64 = write;
        TestBytes.fromBase64 = read;
        vi.stubGlobal('Uint8Array', TestBytes);
    }

    afterEach(() => vi.unstubAllGlobals());

    it.each([true, false])('encodes only the requested recovery slice in a browser (native %s)', (native) => {
        const bytes = new Uint8Array(buildBytes(65536));
        const part = bytes.subarray(5, 65534);
        const expected = Buffer.from(part).toString('base64');
        const write = vi.fn(function writeBytes() {
            return btoa(String.fromCharCode(...this));
        });
        const read = vi.fn((text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
        installByteMethods(native ? write : undefined, native ? read : undefined);
        const view = new Uint8Array(bytes.buffer, part.byteOffset, part.length);
        vi.stubGlobal('Buffer', undefined);
        try {
            const text = encodeBase64(view);
            const decoded = decodeBase64(text);
            expect(text).toBe(expected);
            expect(decoded.length).toBe(part.length);
            expect(decoded.every((v, i) => part[i] === v)).toBe(true);
            expect(write).toHaveBeenCalledTimes(native ? 1 : 0);
            expect(read).toHaveBeenCalledTimes(native ? 1 : 0);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('uses the native typed array methods for both directions when available', () => {
        const buffer = buildBytes(1025);
        const expected = naiveBase64(buffer);
        const write = vi.fn(function writeBytes() {
            return Buffer.from(this).toString('base64');
        });
        const read = vi.fn((text) => new Uint8Array(Buffer.from(text, 'base64')));
        installByteMethods(write, read);
        expect(encode(buffer)).toBe(expected);
        expect(decode(expected)).toEqual(buffer);
        expect(write).toHaveBeenCalledExactlyOnceWith();
        expect(read).toHaveBeenCalledExactlyOnceWith(expected);
    });

    it('round-trips the padded wire text and rejects corrupt data in older browsers', () => {
        installByteMethods();
        for (const n of [0, 1, 2, 3, 32767, 32768, 32769, 65536]) {
            const buffer = buildBytes(n);
            const text = encode(buffer);
            expect(text).toBe(naiveBase64(buffer));
            const result = decode(text);
            expect(result).toBeInstanceOf(ArrayBuffer);
            expect(result.byteLength).toBe(n);
            expect(Buffer.from(result).equals(Buffer.from(buffer))).toBe(true);
        }
        expect(() => decode('!invalid!')).toThrow();
    });
});

describe('_arrayBufferToBase64 chunked encoding (P0-6 §2.4)', () => {
    // 0x8000 is the chunk size; test the boundaries around it plus a large multi-chunk buffer.
    for (const size of [0, 1, 2, 255, 256, 0x8000 - 1, 0x8000, 0x8000 + 1, 100000]) {
        it(`matches the naive per-byte encoding for ${size} bytes`, () => {
            const buffer = buildBytes(size);
            expect(encode(buffer)).toBe(naiveBase64(buffer));
        });
    }

    it('round-trips back to the original bytes via atob', () => {
        const buffer = buildBytes(5000);
        const b64 = encode(buffer);
        const decoded = atob(b64);
        const out = new Uint8Array(decoded.length);
        for (let i = 0; i < decoded.length; i++) out[i] = decoded.charCodeAt(i);
        expect(Array.from(out)).toEqual(Array.from(new Uint8Array(buffer)));
    });
});
