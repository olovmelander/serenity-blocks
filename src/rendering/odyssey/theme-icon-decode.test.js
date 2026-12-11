import {
    describe, expect, it, vi,
} from 'vitest';
import { decodeThemeIcon } from './theme-icon-decode.js';

/** A page's globals, as far as the decode reads them. */
function page({
    fetchFails = false, bitmapFails = false, decodeFails = false, bitmaps = true, fetches = true,
} = {}) {
    const elements = [];
    const blob = { kind: 'blob' };
    const bitmap = { kind: 'bitmap', close: vi.fn() };
    class Image {
        constructor() {
            this.steps = [];
            elements.push(this);
        }

        set src(value) {
            this.steps.push(`src:${value}:${this.decoding}`);
        }

        async decode() {
            this.steps.push('decode');
            if (decodeFails) throw new Error('cannot decode');
        }
    }
    const env = { Image };
    if (fetches) {
        env.fetch = vi.fn(async () => {
            if (fetchFails) throw new TypeError('Failed to fetch');
            return { blob: async () => blob };
        });
    }
    if (bitmaps) {
        env.createImageBitmap = vi.fn(async () => {
            if (bitmapFails) throw new DOMException('The source image could not be decoded.');
            return bitmap;
        });
    }
    return {
        env, elements, blob, bitmap,
    };
}

describe('decodeThemeIcon', () => {
    it('fetches the file and decodes it as a bitmap, with no image element made', async () => {
        const {
            env, elements, blob, bitmap,
        } = page();
        const out = await decodeThemeIcon('/assets/forest-theme-icon-abc123.png', env);
        expect(out).toBe(bitmap);
        expect(env.fetch).toHaveBeenCalledWith('/assets/forest-theme-icon-abc123.png');
        expect(env.createImageBitmap).toHaveBeenCalledWith(blob);
        expect(elements).toHaveLength(0);
    });

    it.each([
        '/assets/a.webp',
        '/assets/a.avif',
        'file:///C:/game/assets/a.png?v=2',
        'data:image/png;base64,AAAA',
    ])('takes any raster format the same way: %s', async (url) => {
        const { env, elements, bitmap } = page();
        expect(await decodeThemeIcon(url, env)).toBe(bitmap);
        expect(elements).toHaveLength(0);
    });

    it.each([
        '/assets/glyph-theme-icon.svg',
        '/assets/glyph-theme-icon.SVG?v=3',
        '/assets/glyph-theme-icon.svg#mark',
        'data:image/svg+xml,%3Csvg/%3E',
    ])('gives an SVG icon to an image element without fetching it: %s', async (url) => {
        const { env, elements } = page();
        const out = await decodeThemeIcon(url, env);
        expect(out).toBe(elements[0]);
        expect(env.fetch).not.toHaveBeenCalled();
        expect(env.createImageBitmap).not.toHaveBeenCalled();
    });

    it('sets async decoding before the source, then waits for the decode', async () => {
        const { env, elements } = page({ bitmaps: false });
        await decodeThemeIcon('/assets/a.png', env);
        expect(elements[0].steps).toEqual(['src:/assets/a.png:async', 'decode']);
    });

    it('falls back to the element when the file cannot be fetched', async () => {
        const { env, elements } = page({ fetchFails: true });
        const out = await decodeThemeIcon('/assets/a.png', env);
        expect(out).toBe(elements[0]);
        expect(env.createImageBitmap).not.toHaveBeenCalled();
    });

    it('falls back to the element when no bitmap can be made from the file', async () => {
        const { env, elements } = page({ bitmapFails: true });
        expect(await decodeThemeIcon('/assets/a.png', env)).toBe(elements[0]);
    });

    it.each([
        ['no bitmaps', { bitmaps: false }],
        ['no fetch', { fetches: false }],
    ])('falls back to the element where the page has %s', async (name, missing) => {
        const { env, elements } = page(missing);
        expect(await decodeThemeIcon('/assets/a.png', env)).toBe(elements[0]);
        if (env.fetch) expect(env.fetch).not.toHaveBeenCalled();
    });

    it('rejects when the element cannot decode either, for the caller to report', async () => {
        const { env } = page({ fetchFails: true, decodeFails: true });
        await expect(decodeThemeIcon('/assets/missing.png', env)).rejects.toThrow('cannot decode');
    });
});
