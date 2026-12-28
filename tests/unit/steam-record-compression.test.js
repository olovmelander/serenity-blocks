import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { gzipSync, gunzipSync } from 'node:zlib';
import {
    afterEach, describe, expect, it, vi,
} from 'vitest';
import { CloudRecordGenerations } from '../../src/core/steam/cloud-record-generations.js';

const hash = (text) => createHash('sha256').update(text).digest('hex');
const payloadText = JSON.stringify({
    records: Array.from({ length: 3000 }, (_, i) => ({ i, label: 'Östersund ☀️', points: i * 37 })),
});

function fixture() {
    const files = new Map();
    const quarantine = vi.fn();
    const service = {
        cloudRead: async (name) => ({ supported: true, data: files.get(name) ?? null }),
        cloudWrite: async (name, value) => {
            files.set(name, value);
            return { success: true };
        },
    };
    const store = new CloudRecordGenerations({
        service, device: 'test', hash, quarantine,
    });
    return { store, files, quarantine };
}

function installBytes(encode, decode) {
    class TestBytes extends Uint8Array {
        static from(source, ...rest) {
            if (typeof source === 'string') throw new Error('Expanded base64 into characters');
            return super.from(source, ...rest);
        }
    }
    TestBytes.fromBase64 = decode ? (text) => new TestBytes(decode(text)) : undefined;
    TestBytes.prototype.toBase64 = encode ? function toBase64() { return encode(this); } : undefined;
    vi.stubGlobal('Uint8Array', TestBytes);
}

describe('compressed Steam recovery generations', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('uses the byte codecs when available and preserves both stored copies for older readers', async () => {
        const encode = vi.fn((bytes) => Buffer.from(bytes).toString('base64'));
        const decode = vi.fn((text) => Buffer.from(text, 'base64'));
        installBytes(encode, decode);
        const { store, files } = fixture();
        await store.write('stats.json', payloadText);
        expect(encode).toHaveBeenCalledOnce();
        expect(decode).toHaveBeenCalledTimes(2);
        expect(files.size).toBe(2);
        vi.unstubAllGlobals();
        for (const stored of files.values()) {
            const envelope = JSON.parse(stored);
            expect(envelope.encoding).toBe('gzip');
            expect(envelope.digest).toBe(hash(payloadText));
            expect(gunzipSync(Buffer.from(envelope.payload, 'base64')).toString()).toBe(payloadText);
        }
        await expect(store.inspect(files.keys().next().value)).resolves.toMatchObject({ payload: payloadText });
    });

    it('reads an older compressed file without expanding the base64 string into an array of characters', async () => {
        const { store, files } = fixture();
        const key = 'records_v1_test_stats_2.json';
        files.set(key, JSON.stringify({
            version: 1,
            generation: 3,
            encoding: 'gzip',
            digest: hash(payloadText),
            payload: gzipSync(payloadText).toString('base64'),
        }));
        installBytes();
        await expect(store.inspect(key)).resolves.toMatchObject({ payload: payloadText, generation: 3 });
    });

    it('quarantines corrupted compressed data without replacing the remaining copy', async () => {
        const { store, files, quarantine } = fixture();
        await store.write('stats.json', payloadText);
        const key = files.keys().next().value;
        files.set(key, JSON.stringify({ ...JSON.parse(files.get(key)), payload: '***' }));
        const before = [...files];
        await expect(store.inspect(key)).resolves.toEqual({ damaged: true });
        expect(quarantine).toHaveBeenCalledWith(key, files.get(key));
        expect([...files]).toEqual(before);
    });
});
