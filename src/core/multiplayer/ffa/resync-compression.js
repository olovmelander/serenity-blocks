// @ts-check

import { gzipSync, gunzipSync } from 'fflate';

// Keep synchronous work to typical room sizes. Larger worlds still use
// the normal chunked transfer. These limits apply before any inflation.
const MAX_PLAIN = 256 * 1024;
const MAX_GZIP = 32 * 1024;

/** @param {Uint8Array} plain */
export function compressRecovery(plain) {
    if (plain.length > MAX_PLAIN) return plain;
    // Give small captures a deeper search. A large capture needing at
    // least 4:1 compression risks falling back to many plain chunks at
    // the gzip limit. Spend one extra search level there, still in one pass.
    /** @type {1 | 2 | 3} */
    let level = 1;
    if (plain.length <= 64 * 1024) level = 3;
    else if (plain.length >= 4 * MAX_GZIP) level = 2;
    const gzip = gzipSync(plain, { level, mem: 0, mtime: 0 });
    return gzip.length <= MAX_GZIP && gzip.length < plain.length ? gzip : plain;
}

/**
 * Legacy JSON cannot start with a gzip signature. Only a live peer expecting
 * recovery may decompress, and the caller must still check the decoded fence.
 * @param {Uint8Array} bytes
 * @param {boolean} active
 * @param {(data: Uint8Array) => number} checksum
 */
export function decompressRecovery(bytes, active, checksum) {
    if (bytes[0] !== 0x1f) return bytes;
    // Require a fixed header without optional fields and a complete trailer.
    if (!active || bytes.length < 20 || bytes.length > MAX_GZIP
        || bytes[1] !== 0x8b || bytes[2] !== 8 || bytes[3] !== 0) {
        throw new Error('Invalid compressed recovery header');
    }
    const trailer = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 8, 8);
    const size = trailer.getUint32(4, true);
    if (size <= bytes.length || size > MAX_PLAIN) throw new Error('Invalid recovery size');
    // fflate truncates at the supplied output limit. Reserve one byte to
    // detect an understated length, then verify the uncompressed CRC too.
    const plain = gunzipSync(bytes, { out: new Uint8Array(size + 1) });
    if (plain.length !== size || checksum(plain) !== trailer.getUint32(0, true)) {
        throw new Error('Invalid compressed recovery contents');
    }
    return plain;
}
